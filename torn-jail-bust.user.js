// ==UserScript==
// @name         BUSTR + Jail lols: Bust Button (Mobile)
// @namespace    https://github.com/Garrincha159/torn-phone-scripts
// @version      1.1.0.202612222303
// @description  BUSTR's busts-left counter and hardness column, plus Jail lols' busting on one big button. Hardest first up to your max; 150 and under with 3 busts left; easiest under 100 with 2 or 1 left.
// @author       Adobi & Ironhydedragon, RussianRob (BUSTR); Ahab [1735214] (Jail lols); merged for Garrincha [539752]
// @match        https://www.torn.com/*
// @license      MIT
// @run-at       document-end
// @grant        none
// @updateURL   https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-jail-bust.user.js
// @downloadURL https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-jail-bust.user.js
// ==/UserScript==

(function () {
'use strict';

////////  GLOBAL VARIABLES
////  State
let GLOBAL_BUSTR_STATE = {
  userSettings: {
    reminderLimits: {
      redLimit: 0, // will be red at this number and under
      greenLimit: 3, // will be green at this number and over
    },
    statsRefreshRate: 60, // time in seconds
    customPenaltyThreshold: 0, // leave at 0 if you want to use the prediction algorithm
    // quickBust: true,
    // quickBail: false,
    showHardnessScore: true, // set to 'false' to remove hardnessScore rendering and reordering
    sortByHardness: true, // false = leave Torn's default order (descending time); toggle via the Hardness column header
  },
  penaltyScore: 0,
  penaltyThreshold: 0,
  availableBusts: 0,
  timestampsArray: [],
  lastFetchTimestampMs: 0,
  renderedView: undefined,
};

const PDA_API_KEY = '###PDA-APIKEY###';
function isPDA() {
  const PDATestRegex = !/^(###).+(###)$/.test(PDA_API_KEY);

  return PDATestRegex;
}

////  Shared between the BUSTR stats and the jail busting part
let bustrStatsReady = false; // true once the bust log was read on this page load
let onBustrStats = () => {};
let ignoreBustMessages = false;
let lastRecordedBustMs = 0;

////  Colors
const greenMossDark = '#4b5738';
const greenMossDarkTranslucent = 'rgb(75, 87, 56, 0.9)';
const greenMoss = '#57693a';
const greenMossTranslucent = 'rgb(87, 105, 58, 0.9)';
const greenApple = '#85b200';
const greenAppleTranslucent = 'rgba(134, 179, 0, 0.4)';

const orangeFulvous = '#d08000';
const orangeFulvousTranslucent = 'rgba(209, 129, 0, 0.3)';
const orangeAmber = '#ffbf00';
const orangeAmberTranslucent = 'rgba(255, 191, 0, 0.4)';

const redFlame = '#e64d1a';
const redFlameTranslucent = 'rgba(230, 77, 25, 0.3)';
const redMelon = '#ffa8a8';
const redMelonTranslucent = 'rgba(255, 168, 168, 0.3)';

// Matches Torn's native nav notification dot (the blue badge on Gym etc.).
// Gradient sampled from Torn's GYM notification dot: saturated medium blue body
// darkening to a shadowed rim at the bottom.
const tornNotifyBlue = 'linear-gradient(180deg, #5489c9 0%, #4278bd 50%, #37567d 100%)';

////  Utils Functions

// The API log can lag behind a bust. Keep our own recent busts so a refresh
// cannot raise the busts-left count until the log has caught up.
function getLocalBusts() {
  try {
    const cutoff = Date.now() / 1000 - 600;
    return (JSON.parse(localStorage.getItem('bustrLocalBusts')) || []).filter((ts) => ts > cutoff);
  } catch (err) {
    return [];
  }
}
function withLocalBusts(logTimestamps) {
  const unused = [...logTimestamps];
  const missing = [];
  for (const ts of getLocalBusts()) {
    const i = unused.findIndex((logTs) => Math.abs(logTs - ts) <= 60);
    if (i === -1) missing.push(ts);
    else unused.splice(i, 1);
  }
  return [...missing, ...logTimestamps];
}

// One successful bust: +128 penalty right away, without waiting for the API.
function recordBust() {
  lastRecordedBustMs = Date.now();
  localStorage.setItem('bustrLocalBusts', JSON.stringify([...getLocalBusts(), Math.floor(Date.now() / 1000)]));
  setPenaltyScore(getPenaltyScore() + 128);
  setAvailableBusts(calcAvailableBusts(getPenaltyScore(), getPenaltyThreshold()));
  renderBustrStats({ availableBusts: getAvailableBusts(), penaltyScore: getPenaltyScore() });
  renderBustrColorClass(getAvailableBusts());
  onBustrStats();
}

function createTimestampsArray(data) {
  let timestamps = [];

  for (const entry in data.log) {
    timestamps.push(data.log[entry].timestamp);
  }

  return timestamps;
}

function calcPenaltyScore(timestampsArray) {
  const currentTime = Date.now() / 1000;

  let score = 0;
  let localScore = 0;
  for (const ts of timestampsArray) {
    const hours = (currentTime - ts) / 60 / 60;
    if (hours <= 72) {
      localScore = 128 / (1 + hours / 10);
      score += localScore;
    }
  }
  return Math.floor(score);
}

function calcPenaltyThreshold(timestampsArray) {
  if (getUserSettings().customPenaltyThreshold && typeof getUserSettings().customPenaltyThreshold === 'number') return getUserSettings().customPenaltyThreshold;
  const period = 24 * 60 * 60 * 3;
  let longestSequence = 0;
  let currentSequence = 1;
  let currentMin = timestampsArray[0];
  let currentMax = timestampsArray[0];
  let firstTimestamp;

  for (let i = 1; i < timestampsArray.length; i++) {
    const TS = timestampsArray[i];
    if (currentMin - TS <= period && currentMax - TS <= period) {
      currentSequence++;
      currentMin = Math.min(currentMin, TS);
      currentMax = Math.max(currentMax, TS);
    } else {
      if (longestSequence < currentSequence) {
        firstTimestamp = currentMin;
      }
      longestSequence = Math.max(longestSequence, currentSequence);
      currentSequence = 1;
      currentMin = TS;
      currentMax = TS;
    }
  }

  let currentMaxScore = 0;
  for (let i = 0; i < timestampsArray.length - longestSequence; i++) {
    let score = 0;
    let localScore = 0;
    const initial_timestamp = timestampsArray[i];
    for (let j = 0; j < longestSequence; j++) {
      const hours = (initial_timestamp - timestampsArray[i + j]) / 60 / 60;
      localScore = 128 / (1 + hours / 10);
      score += localScore;
    }
    currentMaxScore = Math.max(currentMaxScore, score);
  }
  return Math.floor(currentMaxScore);
}

function calcAvailableBusts(penaltyScore, penaltyThreshold) {
  return Math.floor((penaltyThreshold - penaltyScore) / 128);
}

async function fetchBustsData(apiKey) {
  try {
    const url = `https://api.torn.com/user/?selections=log&log=5360&key=${apiKey}`;

    const response = await fetch(url);
    const data = await response.json();
    setLastFetchTimestampMs();

    if (data.error) {
      if (data.error.error === 'Incorrect key' || data.error.error === 'Access level of this key is not high enough') {
        throw new Error(`Error: ${data.error.error}`);
      }
      throw new Error('Something went wrong');
    }
    return data;
  } catch (err) {
    console.error(err);
  }
}

function calcBustrStats(timestampsArray) {
  const penaltyScore = calcPenaltyScore(withLocalBusts(timestampsArray));

  const penaltyThreshold = calcPenaltyThreshold(timestampsArray);

  const availableBusts = calcAvailableBusts(penaltyScore, penaltyThreshold);

  return { penaltyScore, penaltyThreshold, availableBusts };
}

function getLevelJailDurationInfo(playerEl) {
  const levelEl = playerEl.querySelector('.level');
  const durationEl = playerEl.querySelector('.time');

  const level = +levelEl.innerText.match(/\d+/)[0];
  const hours = +durationEl.innerText.match(/\d+(?=h)/) || 0;
  const mins = +durationEl.innerText.match(/\d+(?=m)/) || 0;
  const durationInHours = hours + mins / 60;

  return [level, +durationInHours];
}

function calcHardnessScore(level, durationInHours) {
  return Math.floor(level * (durationInHours + 3));
}

function renderHardnessScore(playerEl, hardnessScore) {
  playerEl.querySelector('.bustr-hardness-score').textContent = hardnessScore;
}

function sortByHardnessScore(playerEl, hardnessScore) {
  // sortByHardness off → clear the flex order so rows fall back to Torn's
  // default DOM order (descending time remaining).
  playerEl.style.order = (getUserSettings().sortByHardness === false) ? '' : hardnessScore;
}

function renderSortToggleBar() {
  const titleRow = document.querySelector('.users-list-title');
  if (!titleRow) return;
  const on = getUserSettings().sortByHardness !== false;
  let bar = document.getElementById('bustr-sort-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'bustr-sort-bar';
    bar.style.cssText = 'display:flex;align-items:center;gap:5px;margin:4px 0 7px;font-size:11px;user-select:none;';
    titleRow.insertAdjacentElement('beforebegin', bar);
  }
  const pill = (active) => 'cursor:pointer;padding:2px 11px;border-radius:11px;font-weight:600;line-height:17px;'
    + (active ? 'background:' + tornNotifyBlue + ';color:#fff;' : 'background:#2c2c2c;color:#9a9a9a;');
  bar.innerHTML =
    '<span style="color:#888;margin-right:3px;">Sort:</span>'
    + '<span class="bustr-seg" data-on="1" style="' + pill(on) + '">Hardness</span>'
    + '<span class="bustr-seg" data-on="0" style="' + pill(!on) + '">Default</span>';
  bar.querySelectorAll('.bustr-seg').forEach((el) => {
    el.addEventListener('click', () => {
      const wantOn = el.dataset.on === '1';
      if ((getUserSettings().sortByHardness !== false) === wantOn) return;
      setUserSettings({ ...getUserSettings(), sortByHardness: wantOn });
      reapplyHardnessOrder();
      renderSortToggleBar();
    });
  });
}

function reapplyHardnessOrder() {
  const on = getUserSettings().sortByHardness !== false;
  for (const playerEl of document.querySelectorAll('ul.user-info-list-wrap > li')) {
    if (playerEl.classList.contains('last')) continue;
    if (!on) { playerEl.style.order = ''; continue; }
    // Prefer the already-rendered hardness score; only fall back to
    // re-parsing the DOM (regex on level/time) when it isn't present.
    const scoreEl = playerEl.querySelector('.bustr-hardness-score');
    const cached = scoreEl ? parseInt(scoreEl.textContent, 10) : NaN;
    if (!Number.isNaN(cached)) {
      playerEl.style.order = cached;
      continue;
    }
    try {
      const [level, durationInHours] = getLevelJailDurationInfo(playerEl);
      playerEl.style.order = calcHardnessScore(level, durationInHours);
    } catch (e) {}
  }
}

//// Callback functions
function submitFormCallback() {
  const inputEl = document.querySelector('#bustr-form__input');
  const submitBtnEl = document.querySelector('#bustr-form__submit');

  const apiKey = inputEl.value;
  if (apiKey.length !== 16) {
    inputEl.style.border = `2px solid ${redFlame}`;
    submitBtnEl.disabled = true;
    return;
  }
  setApiKey(apiKey);
  dismountBustrForm();
  window.location.reload();
}

function inputValidatorCallback(event) {
  const inputEl = document.querySelector('#bustr-form__input');
  const submitBtnEl = document.querySelector('#bustr-form__submit');
  if (event.target.value.length === 16) {
    submitBtnEl.disabled = false;
    inputEl.style.border = '1px solid #444';
  }
  if (event.target.value.length !== 16) {
    submitBtnEl.disabled = true;
  }
}

// Counts busts made with Torn's own buttons. Enter busts are counted from the reply.
function successfulBustMutationCallback(mutationList) {
  if (ignoreBustMessages || Date.now() - lastRecordedBustMs < 1000) return;
  for (const mutation of mutationList) {
    if (!mutation.removedNodes.length || !mutation.target.innerText) continue;
    if (/^You busted ./.test(mutation.target.innerText)) {
      recordBust();
      return;
    }
  }
}

function hardnessScoreCallback() {
  const missing = [...document.querySelectorAll('ul.user-info-list-wrap > li')]
    .some((li) => li.querySelector('.info-wrap') && !li.querySelector('.bustr-hardness-score'));
  if (missing) renderHardnessRows();
}

//// Observers
function getJailObserverTarget() {
  // Scope the bust observer to the jail content area when present so the
  // callback (which reads innerText → forces layout) fires far less often
  // than watching the whole document. Falls back to document.
  return document.querySelector('#mainContainer') || document.body || document;
}

function createJailMutationObserver() {
  const jailObserver = new MutationObserver(successfulBustMutationCallback);
  jailObserver.observe(getJailObserverTarget(), {
    attributes: false,
    childList: true,
    subtree: true,
  });
}

function createHardnessScoreObserver() {
  const harnessScoreObserver = new MutationObserver(hardnessScoreCallback);
  harnessScoreObserver.observe(getJailObserverTarget(), {
    attributes: false,
    childList: true,
    subtree: true,
  });
}

////////  MODEL ////////
////  Getters and Setters
function setGlobalBustrState(newState) {
  GLOBAL_BUSTR_STATE = { ...GLOBAL_BUSTR_STATE, ...newState };
  saveGlobalBustrState();
}
function getGlobalBustrState() {
  return GLOBAL_BUSTR_STATE;
}
function loadGlobalBustrState() {
  if (!localStorage.getItem('globalBustrState')) return;
  const loadedState = JSON.parse(localStorage.getItem('globalBustrState'));
  const userSettings = { ...GLOBAL_BUSTR_STATE.userSettings, ...loadedState.userSettings };
  GLOBAL_BUSTR_STATE = { ...GLOBAL_BUSTR_STATE, ...loadedState, userSettings };
  return localStorage.getItem('globalBustrState');
}
function saveGlobalBustrState() {
  localStorage.setItem('globalBustrState', JSON.stringify(getGlobalBustrState()));
}
function deleteGlobalBustrState() {
  GLOBAL_BUSTR_STATE = {
    userSettings: {
      reminderLimits: {
        redLimit: 0,
        greenLimit: 3,
      },
    },
    penaltyScore: 0,
    penaltyThreshold: 0,
    availableBusts: 0,
    timestampsArray: [],
  };
  localStorage.removeItem('globalBustrState');
}

function getMyViewportWidthType() {
  const width = visualViewport.width;
  return width > 1000 ? 'Desktop' : 'Mobile';
}

function setApiKey(apiKey) {
  localStorage.setItem('bustrApiKey', JSON.stringify(apiKey));
}
function getApiKey() {
  if (isPDA()) return PDA_API_KEY;

  if (!localStorage.getItem('bustrApiKey')) return;

  return JSON.parse(localStorage.getItem('bustrApiKey'));
}

function deleteApiKey() {
  localStorage.removeItem('bustrApiKey');
}

function setUserSettings(newUserSettings, currentState) {
  currentState = currentState || getGlobalBustrState();

  const newState = { ...currentState, userSettings: newUserSettings };
  setGlobalBustrState(newState);
}
function getUserSettings() {
  return getGlobalBustrState().userSettings;
}

function setRenderedView(newRenderedView, currentState) {
  currentState = currentState || getGlobalBustrState();

  const newState = { ...currentState, renderedView: newRenderedView };
  setGlobalBustrState(newState);
}
function getRenderedView(newRenderedView, currentState) {
  return getGlobalBustrState().renderedView;
}

function setTimestampsArray(newTimestampsArr, currentState) {
  currentState = currentState || getGlobalBustrState();

  return setGlobalBustrState({
    ...currentState,
    timestampsArray: newTimestampsArr,
  });
}
function getTimestampsArray() {
  return getGlobalBustrState().timestampsArray;
}

function setLastFetchTimestampMs(currentState) {
  currentState = currentState || getGlobalBustrState();

  const currentTimestampMs = Date.now();
  setGlobalBustrState({
    ...currentState,
    lastFetchTimestampMs: currentTimestampMs,
  });
}
function getLastFetchTimestampMs() {
  return getGlobalBustrState().lastFetchTimestampMs;
}

function setPenaltyThreshold(newPenaltyThreshold, currentState) {
  currentState = currentState || getGlobalBustrState();

  const newState = { ...currentState, penaltyThreshold: newPenaltyThreshold };
  setGlobalBustrState(newState);
}
function getPenaltyThreshold() {
  return getGlobalBustrState().penaltyThreshold;
}

function setPenaltyScore(newPenaltyScore, currentState) {
  currentState = currentState || getGlobalBustrState();

  const newState = { ...currentState, penaltyScore: newPenaltyScore };
  setGlobalBustrState(newState);
}
function getPenaltyScore() {
  return getGlobalBustrState().penaltyScore;
}

function setAvailableBusts(newAvailableBusts, currentState) {
  currentState = currentState || getGlobalBustrState();

  const newState = { ...currentState, availableBusts: newAvailableBusts };
  setGlobalBustrState(newState);
}
function getAvailableBusts() {
  return getGlobalBustrState().availableBusts;
}

////////  VIEW  ////////
////  Stylesheet
const bustrStylesheetHTML = `<style id="bustr-styles">
  .bustr--green {
    --color: ${greenApple}
  }
  .bustr--orange {
    --color: ${orangeFulvous}
  }
  .bustr--red {
    --color: ${redFlame}
  }
  .dark-mode.bustr--green,
  .bustr--green .swiper-slide {
    --color: ${greenApple}
  }
  .dark-mode.bustr--orange,
  .bustr--orange .swiper-slide {
    --color: ${orangeAmber}
  }
  .dark-mode.bustr--red,
  .bustr--red .swiper-slide {
    --color: ${redMelon}
  }

  #bustr-form.header-wrapper-top {
    display: flex;
  }
  #bustr-form.header-wrapper-top .container {
    display: flex;
    justify-content: start;
    align-items: center;
    padding-left: 20px;
  }

  #bustr-form.header-wrapper-top h2 {
    display: block;
    text-align: center;
    margin: 0;
    width: 172px;
  }

  #bustr-form.header-wrapper-top input {
    background: linear-gradient(0deg,#111,#000);
    border-radius: 5px;
    box-shadow: 0 1px 0 hsla(0,0%,100%,.102);
    box-sizing: border-box;
    color: #9f9f9f;
    display: inline;
    font-weight: 400;
    height: 24px;
    width: clamp(170px, 50%, 250px);
    margin: 0 0 0 21px;
    outline: none;
    padding: 0 10px 0 10px;

    font-size: 12px;
    font-style: italic;
    vertical-align: middle;
    border: 0;
    text-shadow: none;
    z-index: 100;
  }
  #bustr-form.header-wrapper-top a {
    margin: 0 8px;
  }

  #nav-jail {
    position: relative;
  }
  #nav-jail .bustr-mobile-amount {
    position: absolute;
    top: 2px;
    right: 4px;
    line-height: 1;
    font-size: 11px;
    font-weight: 700;
    z-index: 10;
    pointer-events: none;
  }

  #nav-jail .bustr-stats,
  #bustr-context .bustr-stats {
    color: var(--color, inherit);
  }
  #nav-jail .bustr-stats span {
    margin-left: unset;
  }

  #bustr-context.bustr-context-menu {
    display: none;
    position: absolute;
    right: -92px;
    padding: 2px 10px;
    z-index: 9999;
    align-items: center;
    background: #373636;
    color: #fff;
    border-radius: 6px;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(0,0,0,.5);
  }
  #bustr-context.bustr-context-menu.bustr-show,
  [class*="contextMenuActive___"] #bustr-context.bustr-context-menu {
    display: flex;
  }
  @media (hover: hover) {
    #nav-jail:hover + #bustr-context.bustr-context-menu { display: flex; }
  }
  #bustr-context .bustr-arrow {
    position: absolute;
    left: -6px;
    top: 50%;
    margin-top: -8px;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 8px 6px 8px 0;
    border-color: transparent #373636 transparent transparent;
  }

  #prefs-tab-menu #bustr-settings {
    display: none;
  }
  #prefs-tab-menu #bustr-settings.active {
    display: block;
  }
  #bustr-settings input[type="number"] {
    height: 24px;
    width: 48px;
    padding: 1px 5px;
    text-align: center;
  }

  #bustr-settings-dropdown:hover {
    background: #fff;
  }
  .dark-mode #prefs-tab-menu #bustr-settings-dropdown:hover {
    background: #444;
  }
  #prefs-tab-menu #bustr-settings-sidetab.active {
    background: #fff;
    color: #999
  }
  .dark-mode #prefs-tab-menu #bustr-settings-sidetab.active {
    background: #444;
    color: #999
  }

  #body .users-list-title {
    display: flex;
    justify-content: start;
    align-items: center;
  }
  #body .users-list-title .title{
    width: 269px;
  }
  #body .users-list-title .time{
    width: 50px;
  }
  #body .users-list-title .level{
    width: 53px;
  }
  #body .users-list-title .reason{
    width: 205px;
  }
  #body .users-list-title .hardness{
    display: block;
    width: 79px;
    text-align: center;
  }

  #body .user-info-list-wrap > li .info-wrap .hardness {
    display: block;
    text-align: center;
  }
  #body .user-info-list-wrap > li .info-wrap .hardness span.title {
    display: none;
  }

  #body .user-info-list-wrap {
    display: flex;
    flex-direction: column;
    justify-content: start;
    align-items: center;
  }
  #body .user-info-list-wrap > li  {
    display: flex;
    flex-wrap: wrap;
    justify-content: start;
    align-items: center;
  }

  #body .user-info-list-wrap > li .info-wrap {
    display: flex;
    flex-wrap: wrap;
    justify-content: start;
    align-items: center;
  }
  #body .user-info-list-wrap > li .info-wrap .time {
    width: 54px;
  }
  #body .user-info-list-wrap > li .info-wrap .level {
    width: 57px;
  }
  #body .user-info-list-wrap > li .info-wrap .reason {
    width: 193px;
  }
  #body .user-info-list-wrap > li .info-wrap .hardness {
    width: 50px;
  }

  @media screen and (max-width:1000px) {
    #bustr-form.header-wrapper-top h2 {
      width: 148px;
    }
    #bustr-form.header-wrapper-top input {
      margin-left: 10px;
    }
  }
  @media screen and (max-width:784px) {
    #bustr-form.header-wrapper-top h2 {
      font-size: 16px;
      width: 80px;
    }
    #body .users-list-title .hardness{
      display: none;
    }
    #body .user-info-list-wrap > li .info-wrap .hardness span.title{
      display: block;
    }
    #body .user-info-list-wrap > li .info-wrap .reason {
      width: 164px;
      border-right: 1px solid rgb(34, 34, 34);
    }
    #body .user-info-list-wrap > li .info-wrap .hardness {
      width: 64px;
    }
  }
    @media screen and (max-width:386px) {

      #body .user-info-list-wrap > li .info-wrap .time {
        width: 98px;
        height: 37px;
      }
      #body .user-info-list-wrap > li .info-wrap .level {
        width: 91px;
        height: 37px;
      }
      #body .user-info-list-wrap > li .info-wrap .reason {
        width: 171px;
        height: 24px;
        border-right: 1px solid rgb(34, 34, 34);
      }
      #body .user-info-list-wrap > li .info-wrap .hardness {
        width: 107px;
      }
    }
  }
    </style>`;
function renderBustrStylesheet() {
  if (document.querySelector('#bustr-styles')) return;
  const headEl = document.querySelector('head');
  headEl.insertAdjacentHTML('beforeend', bustrStylesheetHTML);
}

function renderBustrColorClass(availableBusts) {
  const redLimit = typeof getUserSettings().reminderLimits.redLimit === 'number' ? getUserSettings().reminderLimits.redLimit : 0;
  const greenLimit = typeof getUserSettings().reminderLimits.greenLimit === 'number' ? getUserSettings().reminderLimits.greenLimit : 3;

  if (+availableBusts <= redLimit) {
    if (document.body.classList.contains('bustr--red')) return;
    document.body.classList.add('bustr--red');
    document.body.classList.remove('available___ZS04X', 'bustr--green', 'bustr--orange');
    return;
  }

  if (+availableBusts >= greenLimit) {
    if (document.body.classList.contains('bustr--green')) return;
    document.body.classList.add('available___ZS04X', 'bustr--green');
    document.body.classList.remove('bustr--orange', 'bustr--red');
    return;
  }

  if (availableBusts > redLimit && availableBusts < greenLimit) {
    if (document.body.classList.contains('bustr--orange')) return;
    document.body.classList.add('bustr--orange');
    document.body.classList.remove('available___ZS04X', 'bustr--green', 'bustr--red');
  }
}
//// Init form view
function renderBustrForm() {
  const topHeaderBannerEl = document.querySelector('#topHeaderBanner');
  const bustrFormHTML = `
      <div id="bustr-form" class="header-wrapper-top">
        <div class="container clear-fix">
          <h2>Bustr API</h2>
          <input
            id="bustr-form__input"
            type="text"
            placeholder="Enter a full-acces API key..."
          />
          <a href="#" id="bustr-form__submit"  type="btn" disabled><span class="link-text">Submit</span</button>
        </div>
      </div>`;

  topHeaderBannerEl.insertAdjacentHTML('afterbegin', bustrFormHTML);
}

function dismountBustrForm() {
  document.querySelector('#bustr-form').remove();
}

function renderBustrStats(statsObj) {
  for (const [key, value] of Object.entries(statsObj)) {
    const statsElArr = [...document.querySelectorAll(`.bustr-stats__${key}`)];
    statsElArr.forEach((el) => (el.textContent = value));
  }
}

async function requireElement(selectors) {
  try {
    await new Promise((res, rej) => {
      if (document.querySelector(selectors)) {
        res();
        return;
      }

      const maxCycles = 500;
      let current = 1;
      const interval = setInterval(() => {
        if (document.querySelector(selectors)) {
          clearInterval(interval);
          res();
        }
        if (current === maxCycles) {
          clearInterval(interval);
          rej('Timeout: Could not find jail link');
        }
        current++;
      }, 10);
    });
  } catch (err) {
    console.error(err);
  }
}

//// Desktop view
async function renderBustrDesktopView() {
  try {
    await requireElement('#nav-jail a');
    const jailLinkEl = document.querySelector('#nav-jail a');
    if (jailLinkEl.querySelector('.bustr-stats')) return;

    const statsHTML = `
        <span class="amount___p8QZX bustr-stats">
          <span class="bustr-stats__penaltyScore">#</span> / <span class="bustr-stats__penaltyThreshold">#</span> : <span class="bustr-stats__availableBusts">#</span>
        </span>`;

    jailLinkEl.insertAdjacentHTML('beforeend', statsHTML);
  } catch (err) {
    console.error(err);
  }
}

//// Mobile view
function renderMobileBustrNotification() {
  const navJailEl = document.querySelector('#nav-jail');

  const notificationHTML = `
    <div class="bustr-mobile-amount bustr-stats"><span class="bustr-stats__availableBusts">#</span></div>`;
  navJailEl.insertAdjacentHTML('beforeend', notificationHTML);
}

async function renderBustrMobileView() {
  try {
    await requireElement('#nav-jail a');
    const jailLinkEl = document.querySelector('#nav-jail');
    if (jailLinkEl.querySelector('.bustr-mobile-amount')) return;

    renderMobileBustrNotification();

    const bustrContextMenuHTML = `
      <div id="bustr-context" class='bustr-context-menu'>
        <span class='bustr-stats'>
        <span class="bustr-stats__penaltyScore">#</span> / <span class="bustr-stats__penaltyThreshold">#</span> : <span class="bustr-stats__availableBusts">#</span>
        </span>
        <span class='bustr-arrow'></span>
      </div>`;

    jailLinkEl.insertAdjacentHTML('afterend', bustrContextMenuHTML);

    const jailAnchor = jailLinkEl.querySelector('a');
    const popupEl = document.querySelector('#bustr-context');
    if (jailAnchor && popupEl) {
      let lpTimer = null;
      let lpFired = false;
      jailAnchor.addEventListener('touchstart', () => {
        lpFired = false;
        lpTimer = setTimeout(() => { lpFired = true; popupEl.classList.add('bustr-show'); }, 350);
      }, { passive: true });
      jailAnchor.addEventListener('touchmove', () => clearTimeout(lpTimer), { passive: true });
      jailAnchor.addEventListener('touchend', (e) => { clearTimeout(lpTimer); if (lpFired) e.preventDefault(); });
      jailAnchor.addEventListener('click', (e) => { if (lpFired) { e.preventDefault(); e.stopPropagation(); lpFired = false; } });
      document.addEventListener('touchstart', (e) => {
        if (popupEl.classList.contains('bustr-show') && !jailAnchor.contains(e.target) && !popupEl.contains(e.target)) {
          popupEl.classList.remove('bustr-show');
        }
      }, { passive: true });
    }
  } catch (err) {
    console.error(err);
  }
}

function renderHardnessJailView() {
  const headingsContainerEl = document.querySelector('.users-list-title');
  const hardnessTitleHTML = `
    <span class="hardness title-divider divider-spiky">Hardness</span>`;
  if (!headingsContainerEl.querySelector('span.hardness')) {
    headingsContainerEl.children[3].insertAdjacentHTML('afterend', hardnessTitleHTML);
  }

  const playerRowsArr = [...document.querySelectorAll('.user-info-list-wrap > li')];
  playerRowsArr.forEach((el) => {
    const playerInfoContainerEl = el.querySelector('.info-wrap');
    const hardnessScoreHTML = `
      <span class="hardness reason">
        <span class="title bold">HARDNESS</span>
        <span class="bustr-hardness-score">#####</span>
      </span>`;

    if (!playerInfoContainerEl) return;
    if (!playerInfoContainerEl.querySelector('.hardness.reason')) {
      playerInfoContainerEl.children[2].insertAdjacentHTML('afterend', hardnessScoreHTML);
    }
  });
}

////////  CONTROLLERS  ////////
async function initController() {
  try {
    renderBustrStylesheet();

    if (isPDA() && !getApiKey()) {
      setApiKey(PDA_API_KEY);
    }

    if (getMyViewportWidthType() === 'Desktop') {
      await renderBustrDesktopView();
      setRenderedView('Desktop');
    }
    if (getMyViewportWidthType() === 'Mobile') {
      await renderBustrMobileView();
      setRenderedView('Mobile');
    }

    if (getApiKey()) return;

    // if not saved render bustr form
    renderBustrForm();

    // set event liseners
    //// Event listeners
    document.querySelector('#bustr-form__submit').addEventListener('click', submitFormCallback);
    document.querySelector('#bustr-form__input').addEventListener('input', inputValidatorCallback);
    document.querySelector('#bustr-form__input').addEventListener('keyup', (event) => {
      if (event.key === 'Enter' || event.keyCode === 13) {
        submitFormCallback();
      }
    });
  } catch (err) {
    console.error(err);
  }
}

//// load
async function loadController() {
  try {
    // guard clause if no api key
    if (!getApiKey()) return;

    loadGlobalBustrState();

    // fetch data
    const data = await fetchBustsData(getApiKey());
    if (!data) return; // keep the last known numbers
    setTimestampsArray(createTimestampsArray(data));

    const statsObj = calcBustrStats(getTimestampsArray());
    setPenaltyScore(statsObj.penaltyScore);
    setPenaltyThreshold(statsObj.penaltyThreshold);
    setAvailableBusts(statsObj.availableBusts);

    // render color class
    renderBustrColorClass(getAvailableBusts());

    // render stats
    renderBustrStats(statsObj);
    bustrStatsReady = true;
    onBustrStats();
  } catch (err) {
    // deleteApiKey();
    console.error(err);
  }
}

function successfulBustUpdateController() {
  createJailMutationObserver();
}

function refreshStatsController() {
  const statsRefreshRate = typeof getUserSettings().statsRefreshRate === 'number' && getUserSettings().statsRefreshRate > 0 ? getUserSettings().statsRefreshRate : 60;
  setInterval(async () => {
    await loadController();
  }, statsRefreshRate * 1000);
}

async function viewportResizeController() {
  try {
    visualViewport.addEventListener('resize', async (e) => {
      if (!getRenderedView()) return;

      const viewportWidthType = getMyViewportWidthType();
      if (viewportWidthType !== getRenderedView()) {
        initController();
        await loadController();
      }
    });
  } catch (error) {
    console.error(error); // TEST
  }
}

function hardnessScoreController() {
  if (window.location.pathname !== '/jailview.php') return;
  createHardnessScoreObserver();
  renderHardnessRows();
}

function renderHardnessRows() {
  if (!document.querySelector('.users-list-title')) return;
  renderHardnessJailView();
  renderSortToggleBar();
  for (const playerEl of document.querySelectorAll('ul.user-info-list-wrap > li')) {
    if (!playerEl.querySelector('.bustr-hardness-score')) continue;
    try {
      const [level, durationInHours] = getLevelJailDurationInfo(playerEl);
      const hardnessScore = calcHardnessScore(level, durationInHours);
      renderHardnessScore(playerEl, hardnessScore);
      sortByHardnessScore(playerEl, hardnessScore);
    } catch (err) {}
  }
}

////////  JAIL BUSTING (from Jail lols by Ahab [1735214])  ////////
// One Enter press (or one click on Bust) = at most one bust request.
//   4 or more busts left : hardest prisoner at or under "Max hardness"
//   3 left               : hardest prisoner at or under "3 left max" (150)
//   2 or 1 left          : easiest prisoner at or under "2-1 left max" (99)
//   0 left               : Enter does nothing
// Nobody to bust on this page: Enter changes page instead.
//   not on the last page -> last page;  on the last page -> the one before it
const DEFAULT_LOW_MAX = 150;
const DEFAULT_LAST_MAX = 99;
const MOBILE = true; // true: big thumb button instead of the small Bust button

const jailStyles = `
#bustNerve{
  appearance: none;
  border-radius: 8px;
  height: 4px;
  width: 20%;
  --chat-range-range-color: var(--chat-theme-dark, #000) var(--chat-theme-light, #e5e5e5);
  --chat-range-progress-color-default: var(--chat-theme-dark, #00698c) var(--chat-theme-light, rgba(0, 102, 153, .4));
  --chat-range-progress-color-hover: var(--chat-theme-dark, #6edbff) var(--chat-theme-light, rgba(0, 102, 153, .8));
}
#bustNerve::-webkit-slider-thumb{
    -webkit-appearance: none;
    background-color: var(--chat-color-surface);
    border-color: #6edbff #8cb5c9;
    border-color: var(--chat-theme-dark,#6edbff) var(--chat-theme-light,#8cb5c9);
    border-radius: 50%;
    border-style: solid;
    border-width: 2px;
    cursor: pointer;
    height: 14px;
    width: 14px
}
#bustNerve:hover{
  background: linear-gradient(to right, var(--chat-range-progress-color-hover) 100.00%, var(--chat-range-range-color) 100.00%, var(--chat-range-range-color) 100%);
}
.bustr-num{
  -webkit-appearance: none;
  appearance: none;
  background: var(--input-background-color);
  color: var(--input-color);
  border-radius: 5px;
  border: 1px solid;
  border-color: var(--input-border-color);
  text-align: center;
}
.bustr-num::-webkit-outer-spin-button,
.bustr-num::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
.bustr-num:hover {
  border-color: var(--input-hover-border-color);
}
#bustBtn{
    margin-left: 20px;
    border-radius: 5px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    vertical-align: middle;
    background: var(--chat-theme-dark, linear-gradient(180deg, #555 0, #333 100%)) var(--chat-theme-light, linear-gradient(180deg, #fff 0, #ddd 100%));
    border: var(--chat-theme-dark, 0) var(--chat-theme-light, 1px solid #ccc);
    box-shadow: var(--chat-theme-dark, 0 0 2px #000) var(--chat-theme-light, 0);
    color: var(--chat-theme-dark, #ddd) var(--chat-theme-light, #666) !important;
    width: 50px;
    height: 25px;
}
#bustBtn:hover{
    background: var(--chat-theme-dark, linear-gradient(180deg, #666 0, #444 100%)) var(--chat-theme-light, #fff);
}
.bustr-next { box-shadow: inset 3px 0 0 ${greenApple}; }
.bustr-controls { font-size: 12px; font-weight: normal; display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-left: 8px; }
#bustrBig {
  position: fixed; right: 12px; bottom: 84px; z-index: 99999;
  min-width: 116px; min-height: 64px; padding: 8px 14px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  border: 0; border-radius: 14px; background: #444; color: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, .6);
  touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
#bustrBig.bustr-big-bust { background: ${greenMoss}; }
#bustrBig:active { filter: brightness(1.3); }
#bustrBigLabel { font-size: 18px; font-weight: 700; line-height: 22px; }
#bustrBigSub { font-size: 12px; line-height: 16px; }
`;

function initJailBusting() {
  const $ = window.jQuery;
  const MSG = 'div[class*="msg right-round"]';

  let prisoners = {}; // user_id -> hardness, for the page being shown
  let busy = false; // a bust or a refresh is in flight
  let changingPage = false;
  let pageTimer = null;
  let escaped = false;
  let escaping = false;
  let escapeMsg = '';
  let escapeText = '';

  const readNumber = (key, fallback) => {
    const n = parseInt(localStorage.getItem(key), 10);
    return Number.isNaN(n) ? fallback : n;
  };
  const maxHardness = () => readNumber('hardnessValue', null);
  const lowMax = () => readNumber('bustrLowMax', DEFAULT_LOW_MAX);
  const lastMax = () => readNumber('bustrLastMax', DEFAULT_LAST_MAX);
  const nervePerBust = () => readNumber('bustNerve', 5);
  const setMsg = (text) => $(MSG).text(text);

  function currentNerve() {
    const els = [
      document.querySelector('div[class*="nerve_"] [class*="alue"]'),
      document.querySelector('a[class*="nerve_"] [class*="bar-value"]'),
    ];
    for (const el of els) {
      const n = el ? parseInt(el.textContent, 10) : NaN;
      if (!Number.isNaN(n)) return n;
    }
    return null; // unreadable: let Torn decide
  }

  // The hardness cap that applies right now, or a reason not to bust.
  function plan() {
    if (maxHardness() === null) return { stop: 'Set a maximum hardness score for attempted busts' };
    if (!getApiKey()) return { stop: 'Busts left unknown: add your API key in the Bustr box at the top' };
    if (!bustrStatsReady) return { stop: 'Waiting for the busts-left count from the API...' };
    const left = getAvailableBusts();
    if (left <= 0) return { stop: `0 busts left (${getPenaltyScore()} / ${getPenaltyThreshold()}), Enter is paused` };
    if (left <= 2) return { left, cap: Math.min(maxHardness(), lastMax()), easiest: true };
    if (left === 3) return { left, cap: Math.min(maxHardness(), lowMax()) };
    return { left, cap: maxHardness() };
  }

  const targets = ({ cap, easiest }) =>
    Object.entries(prisoners)
      .filter(([, hardness]) => hardness <= cap)
      .sort((a, b) => (easiest ? a[1] - b[1] : b[1] - a[1]));

  const rowOf = (id) => $(`.user-info-list-wrap a.user.name[href$="XID=${id}"]`).closest('li');
  const idOf = (link) => ((link.getAttribute('href') || '').match(/XID=(\d+)/) || [])[1];

  function jailed() {
    return !escaped && $('li[class^="icon16___"], li[class*=" icon16___"]').length > 0;
  }

  //// Rendering
  function updateCount() {
    const p = plan();
    const list = p.stop ? [] : targets(p);
    $('#hardCount').text(p.stop ? ' | paused' : ` | ${list.length} to bust (max ${p.cap})`);
    $('.bustr-next').removeClass('bustr-next');
    if (list.length) rowOf(list[0][0]).addClass('bustr-next');
    if (MOBILE) updateBigButton(p, list);
  }

  function updateBigButton(p, list) {
    const page = nextPage();
    let label = page ? `Page ${page}` : 'Refresh';
    if (jailed()) label = 'Jailed';
    else if (p.stop) label = 'Paused';
    else if (list.length) label = `Bust ${list[0][1]}`;
    $('#bustrBigLabel').text(label);
    $('#bustrBigSub').text(p.stop ? '' : `${p.left} left, max ${p.cap}`);
    $('#bustrBig').toggleClass('bustr-big-bust', label.startsWith('Bust'));
  }

  function display() {
    updateCount();
    if (jailed()) return showEscape();
    const p = plan();
    if (p.stop) return setMsg(p.stop);
    const nerve = currentNerve();
    if (nerve !== null && nerve < nervePerBust()) return setMsg('Not enough nerve to bust');
    const list = targets(p);
    if (list.length) return setMsg(`Next bust: hardness ${list[0][1]} (max ${p.cap}, ${p.left} left)`);
    const page = nextPage();
    setMsg(`Nobody at ${p.cap} or under here (${p.left} left). Next: ${page ? 'page ' + page : 'refresh'}`);
  }

  //// Pages
  const activePage = () => parseInt($('a.page-number.active').attr('page'), 10) || 1;
  function lastPage() {
    const pages = $('a.page-number').get().map((a) => parseInt(a.getAttribute('page'), 10) || 1);
    return Math.max(1, ...pages);
  }
  // Last page <-> the one before it. null when there is only one page.
  function nextPage() {
    const last = lastPage();
    if (activePage() !== last) return last;
    return last > 1 ? last - 1 : null;
  }
  function goToPage(page) {
    const links = $(`a.page-number[page="${page}"]`).get();
    // The arrows carry a page number too, so prefer the numbered button.
    const link = links.find((a) => parseInt(a.textContent, 10) === page) || links[0];
    if (!link) return false;
    setMsg(`Going to page ${page}...`);
    link.click();
    return true;
  }

  //// Jail list
  function refreshList() {
    return $.ajax({
      url: `https://www.torn.com/jailview.php?${Date.now()}=${Math.random()}&rfcv=${window.getRFC()}`,
      type: 'POST',
      data: { action: 'jail', start: (activePage() - 1) * 50 },
      timeout: 15000,
    });
  }

  function hardnessFrom(level, time) {
    const hours = +(String(time).match(/\d+(?=h)/) || [0])[0];
    const mins = +(String(time).match(/\d+(?=m)/) || [0])[0];
    return calcHardnessScore(+level, hours + mins / 60);
  }

  // Used when Torn's first list request finished before this script was listening.
  function readPrisonersFromPage() {
    $('.user-info-list-wrap > li').each(function () {
      const link = this.querySelector('a.user.name');
      const id = link && idOf(link);
      if (!id) return;
      try {
        const [level, hours] = getLevelJailDurationInfo(this);
        prisoners[id] = calcHardnessScore(level, hours);
      } catch (err) {}
    });
  }

  function onJailList(data) {
    const players = Object.values(data.data.players || {});
    const info = data.info_text || data.data.info_text || '';
    takeEscapeText(new DOMParser().parseFromString(info, 'text/html').querySelector('a.jail-escape'));

    prisoners = {};
    for (const p of players) {
      prisoners[p.user_id] = hardnessFrom(p.level, p.time);
      if (rowOf(p.user_id).length) continue;
      $('.user-info-list-wrap').append(`
        <li class="">
            ${p.online_offline}
            <span class="user-wrap user-faction">${p.print_tag}</span>
            <span class="user-wrap user-name">${p.print_name}</span>
            <span class="info-wrap">
                <span class="time"><span class="title bold">TIME</span> ${p.time}</span>
                <span class="level"><span class="title bold">LEVEL</span> ${p.level}</span>
                <span class="reason">${p.jailreason}</span>
            </span>
            <a class="bye t-gray-3" href="jailview.php?XID=${p.user_id}&action=rescue&step=buy">
                <span class="bye-icon"></span>
                <span class="title bold wai">BUY</span>
            </a>
            <a class="bust t-gray-3" href="jailview.php?XID=${p.user_id}&action=rescue&step=breakout">
                <span class="bust-icon"></span>
                <span class="title bold wai">BUST</span>
            </a>
            <div class="confirm-bye"></div>
            <div class="confirm-bust"></div>
            <div class="bottom-white"></div>
        </li>`);
    }
    $('.user-info-list-wrap a.user.name')
      .filter((_, el) => !(idOf(el) in prisoners))
      .closest('li')
      .remove();
    if (data.total !== undefined) $('span[class*="total"]').text(data.total);

    if (getUserSettings().showHardnessScore) {
      renderHardnessRows();
      // Rows Torn left in place still show their old time: use the fresh score.
      for (const [id, hardness] of Object.entries(prisoners)) {
        const row = rowOf(id)[0];
        if (!row || !row.querySelector('.bustr-hardness-score')) continue;
        renderHardnessScore(row, hardness);
        sortByHardnessScore(row, hardness);
      }
    }
    if (changingPage) {
      changingPage = false;
      clearTimeout(pageTimer);
      busy = false;
    }
    display();
  }

  $(document).ajaxSuccess((event, xhr, settings) => {
    if (!settings.url.includes('jailview.php') || (settings.type || '').toUpperCase() !== 'POST') return;
    let data;
    try {
      data = JSON.parse(xhr.responseText);
    } catch (err) {
      return;
    }
    if (data && data.data && data.data.players) onJailList(data);
  });

  //// Busting
  function forget(id) {
    rowOf(id).remove();
    delete prisoners[id];
  }

  function bust() {
    if (busy) return;
    if (jailed()) return showEscape();
    const p = plan();
    if (p.stop) return setMsg(p.stop);
    const nerve = currentNerve();
    if (nerve !== null && nerve < nervePerBust()) return setMsg('Not enough nerve to bust');
    if (!Object.keys(prisoners).length) readPrisonersFromPage();

    const list = targets(p);
    busy = true;
    if (!list.length) {
      const page = nextPage();
      if (page) {
        changingPage = true;
        pageTimer = setTimeout(() => { changingPage = false; busy = false; setMsg('The page did not load, try again'); }, 8000);
        if (goToPage(page)) return;
        clearTimeout(pageTimer);
        changingPage = false;
      }
      setMsg('Refreshing...');
      refreshList()
        .fail(() => setMsg('Refresh failed'))
        .always(() => { busy = false; });
      return;
    }

    const [id, hardness] = list[0];
    setMsg(`Busting hardness ${hardness}...`);
    $.ajax({
      url: `https://www.torn.com/jailview.php?XID=${id}&action=rescue&step=breakout1&rfcv=${window.getRFC()}`,
      dataType: 'text',
      timeout: 15000,
    })
      .done((response) => {
        let r;
        try {
          r = JSON.parse(response);
        } catch (err) {
          setMsg('Unexpected reply from Torn, reload the page');
          return;
        }
        const msg = String(r.msg || '');
        ignoreBustMessages = true; // counted here, so the page watcher must not count it again
        setTimeout(() => { ignoreBustMessages = false; }, 0);
        $(MSG).html(msg);
        if (r.color === 'green') {
          forget(id);
          recordBust();
        } else if (msg.includes('no longer in jail')) {
          forget(id);
        }
        updateCount();
      })
      .fail(() => {
        setMsg('Bust request failed, checking the log...');
        loadController();
      })
      .always(() => { busy = false; });
  }

  //// Escape
  function takeEscapeText(own) {
    if (own && own.textContent.trim()) escapeText = own.textContent.trim();
  }

  function showEscape() {
    takeEscapeText($(`${MSG} a.jail-escape`)[0]);
    if (escapeMsg) {
      const $m = $('<div>').html(escapeMsg);
      const $own = $m.find('a.jail-escape');
      const again = '<a href="#" class="t-blue escapeLink">Try again</a>';
      if ($own.length) $own.replaceWith(again);
      else $m.append(' ' + again);
      $(MSG).html($m.html());
    } else {
      $(MSG).html('<a href="#" class="t-blue escapeLink"></a>').find('a.escapeLink').text(escapeText || 'Try to escape');
    }
  }

  $(document).on('click', 'a.escapeLink', (e) => {
    e.preventDefault();
    if (escaping) return;
    escaping = true;
    setMsg('Attempting escape...');
    $.get('https://www.torn.com/jailview.php?action=escape&rfcv=' + window.getRFC(), (response) => {
      let msg = response;
      let ok = false;
      try {
        const r = typeof response === 'string' ? JSON.parse(response) : response;
        msg = r.msg || response;
        ok = r.color === 'green';
      } catch (err) {}
      if (ok) {
        escaped = true;
        escapeMsg = '';
        $(MSG).html(msg);
        setTimeout(display, 2000);
      } else {
        escapeMsg = msg;
        showEscape();
      }
    })
      .fail(() => {
        escapeMsg = 'Escape request failed';
        showEscape();
      })
      .always(() => { escaping = false; });
  });

  //// Controls
  $('<style>').text(jailStyles).appendTo('head');
  $('div.users-list-title span.title').first().append('<span id="hardCount"></span>');
  const controlsHtml = `
    <span class="bustr-controls">
      <label for="hardnessScore">Max hardness:</label>
      <input id="hardnessScore" class="bustr-num" type="number" min="0" style="width:50px"/>
      <label for="bustrLowMax">3 left max:</label>
      <input id="bustrLowMax" class="bustr-num" type="number" min="0" style="width:50px"/>
      <label for="bustrLastMax">2-1 left max:</label>
      <input id="bustrLastMax" class="bustr-num" type="number" min="0" style="width:50px"/>
      <label for="bustNerve">Nerve per bust:</label>
      <input id="bustNerve" type="range" min="2" max="5" step="1" style="width:50px"/>
      <span id="bustNerveValue"></span>
      ${MOBILE ? '' : '<button id="bustBtn" type="button">Bust</button>'}
    </span>`;
  if (MOBILE) {
    $('div.users-list-title').first().before(controlsHtml);
    $('body').append('<button id="bustrBig" type="button"><span id="bustrBigLabel">Bust</span><span id="bustrBigSub"></span></button>');
  } else {
    $('h4[id*="skip-to-content"]').first().append(controlsHtml);
  }
  $('#hardnessScore').val(maxHardness() === null ? '' : maxHardness());
  $('#bustrLowMax').val(lowMax());
  $('#bustrLastMax').val(lastMax());
  $('#bustNerve').val(nervePerBust());

  function paintSlider(hover) {
    const n = (((nervePerBust() - 2) / 3) * 100).toFixed(2);
    const on = `var(--chat-range-progress-color-${hover ? 'hover' : 'default'})`;
    const off = 'var(--chat-range-range-color)';
    $('#bustNerve')[0].style.background = `linear-gradient(to right, ${on} ${n}%, ${off} ${n}%, ${off} 100%)`;
    $('#bustNerveValue').text(nervePerBust());
  }

  if ($('#bustNerve').length) {
    paintSlider(false);
    $('#bustNerve')
      .on('mouseenter', () => paintSlider(true))
      .on('mouseleave', () => paintSlider(false))
      .on('input', function () {
        localStorage.setItem('bustNerve', this.value);
        paintSlider(true);
        display();
      });
  }

  const saveNumber = (key) => function () {
    if (this.value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, this.value);
    display();
  };
  $('#hardnessScore').on('input', saveNumber('hardnessValue'));
  $('#bustrLowMax').on('input', saveNumber('bustrLowMax'));
  $('#bustrLastMax').on('input', saveNumber('bustrLastMax'));

  // Enter on the focused button must not also fire its click.
  $('#bustBtn, #bustrBig')
    .on('keydown', (e) => { if (e.which === 13) e.preventDefault(); })
    .on('click', bust);

  $(document).on('keyup', (e) => {
    if (e.which !== 13) return;
    if ($(e.target).is('input:not([type="range"]), textarea, select') || e.target.isContentEditable) return;
    bust();
  });

  //// Start
  readPrisonersFromPage();
  let hadStats = bustrStatsReady;
  onBustrStats = () => {
    if (hadStats) return updateCount();
    hadStats = true;
    display();
  };
  if (jailed()) showEscape();
  else display();
}

function startJailBusting() {
  if (window.location.pathname !== '/jailview.php') return;
  let tries = 0;
  const tick = () => {
    if (window.jQuery && window.getRFC && document.querySelector('div.users-list-title span.title')) return initJailBusting();
    if (++tries < 600) setTimeout(tick, 50);
  };
  tick();
}

//// Promise race conditions
// necessary as PDA scripts are inject after window.onload
const PDAPromise = new Promise((res, rej) => {
  if (document.readyState === 'complete') res();
});

const browserPromise = new Promise((res, rej) => {
  window.addEventListener('load', () => res());
});

loadGlobalBustrState();
startJailBusting();

(async function () {
  try {
    await Promise.race([PDAPromise, browserPromise]);
    await initController();
    await loadController();
    if (getUserSettings().showHardnessScore) {
      hardnessScoreController();
    }
    successfulBustUpdateController();
    refreshStatsController();
    viewportResizeController();
  } catch (err) {
    console.error(err);
  }
})();
})();
