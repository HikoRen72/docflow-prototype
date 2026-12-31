const STORAGE_KEY = 'docflow_session';
const ACCOUNT_STORAGE_KEY = 'docflow_demo_accounts';
const PAPER_STORAGE_KEY = 'docflow_working_papers';
const MEETING_STORAGE_KEY = 'docflow_meetings';
const NOTIFICATION_READ_STORAGE_KEY = 'docflow_read_notifications';
const MINUTES_DATABASE_NAME = 'docflow_minutes';
const MINUTES_STORE_NAME = 'minutes';
const PAPER_ATTACHMENTS_STORE_NAME = 'paper-attachments';
let minutesRenderVersion = 0;
let committeeApprovedRenderVersion = 0;
let committeeMinutePreviewUrl = '';

const defaultAccounts = {
  staff1: { username: 'staff1', password: '1234', name: 'Putra', roleKey: 'staff', role: 'KHTC Staff' },
  staff2: { username: 'staff2', password: '1234', name: 'Ammar', roleKey: 'staff', role: 'KHTC Staff' },
  committee1: { username: 'committee1', password: '1234', name: 'Ibrahim', roleKey: 'committee', role: 'JKPA Committee Panel' },
  committee2: { username: 'committee2', password: '1234', name: 'Yan', roleKey: 'committee', role: 'JKPA Committee Panel' },
  secretariat1: { username: 'secretariat1', password: '1234', name: 'Balqis', roleKey: 'secretariat', role: 'Secretariat' },
  secretariat2: { username: 'secretariat2', password: '1234', name: 'Yasmin', roleKey: 'secretariat', role: 'Secretariat' }
};

const rolePages = {
  staff: 'staff.html',
  committee: 'committee.html',
  secretariat: 'secretariat.html'
};

const allowedRolePages = {
  staff: ['staff', 'create-working-paper', 'manage-working-papers'],
  committee: ['committee'],
  secretariat: ['secretariat']
};

const seededPaperRecords = new Set([
  'WP-1001|Draft Working Paper',
  'WP-1002|Amendment Working Paper',
  'WP-1003|Submitted Working Paper',
  'WP-1004|Approved Working Paper'
]);

function getSession() {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

function setSession(user) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
}

function getAccounts() {
  const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
  if (!raw) {
    localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(defaultAccounts));
    return defaultAccounts;
  }

  const accounts = JSON.parse(raw);
  if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts)) {
    throw new Error('Saved demo accounts are invalid. Please clear the browser storage and try again.');
  }
  let changed = false;
  Object.entries(defaultAccounts).forEach(([username, defaults]) => {
    const account = accounts[username];
    if (!account || typeof account !== 'object') {
      accounts[username] = { ...defaults };
      changed = true;
      return;
    }
    for (const field of ['username', 'name', 'roleKey', 'role']) {
      if (account[field] !== defaults[field]) {
        account[field] = defaults[field];
        changed = true;
      }
    }
  });
  if (changed) localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(accounts));
  return accounts;
}

function authenticateAccount(username, password) {
  const accounts = getAccounts();
  const account = Object.prototype.hasOwnProperty.call(accounts, username) ? accounts[username] : null;
  if (!account || account.password !== password) return null;

  return {
    username: account.username,
    name: account.name,
    roleKey: account.roleKey,
    role: account.role
  };
}

function updateLocalPassword(username, password) {
  const accounts = getAccounts();
  if (!Object.prototype.hasOwnProperty.call(accounts, username)) return false;
  accounts[username].password = password;
  localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(accounts));
  return true;
}

function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

function getPapers() {
  const raw = localStorage.getItem(PAPER_STORAGE_KEY);
  if (!raw) return [];

  const papers = JSON.parse(raw);
  if (!Array.isArray(papers)) {
    throw new Error('Saved working papers are invalid. Please clear the browser storage and try again.');
  }
  return papers;
}

function setPapers(papers) {
  localStorage.setItem(PAPER_STORAGE_KEY, JSON.stringify(papers));
}

function getMeetings() {
  const raw = localStorage.getItem(MEETING_STORAGE_KEY);
  if (!raw) return [];

  const meetings = JSON.parse(raw);
  if (!Array.isArray(meetings)) {
    throw new Error('Saved meetings are invalid. Please clear the browser storage and try again.');
  }
  return meetings;
}

function setMeetings(meetings) {
  localStorage.setItem(MEETING_STORAGE_KEY, JSON.stringify(meetings));
}

function openDocFlowDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MINUTES_DATABASE_NAME, 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(MINUTES_STORE_NAME)) {
        database.createObjectStore(MINUTES_STORE_NAME, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(PAPER_ATTACHMENTS_STORE_NAME)) {
        database.createObjectStore(PAPER_ATTACHMENTS_STORE_NAME, { keyPath: 'paperId' });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(new Error('Could not open browser storage for documents.'));
  });
}

async function getMeetingMinutes() {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(MINUTES_STORE_NAME, 'readonly');
    const request = transaction.objectStore(MINUTES_STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not load saved meeting minutes.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(new Error('Could not load saved meeting minutes.'));
    };
  });
}

async function saveMeetingMinute(minute) {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(MINUTES_STORE_NAME, 'readwrite');
    transaction.objectStore(MINUTES_STORE_NAME).put(minute);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error('The minutes file could not be saved in this browser.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error('The minutes file could not be saved in this browser.'));
    };
  });
}

async function deleteMeetingMinute(minuteId) {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(MINUTES_STORE_NAME, 'readwrite');
    transaction.objectStore(MINUTES_STORE_NAME).delete(minuteId);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error('The meeting minutes could not be deleted.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error('The meeting minutes could not be deleted.'));
    };
  });
}

async function savePaperAttachment(paperId, file) {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PAPER_ATTACHMENTS_STORE_NAME, 'readwrite');
    transaction.objectStore(PAPER_ATTACHMENTS_STORE_NAME).put({
      paperId,
      fileName: file.name,
      file
    });
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error('The working-paper file could not be saved in this browser.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error('The working-paper file could not be saved in this browser.'));
    };
  });
}

async function getPaperAttachment(paperId) {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PAPER_ATTACHMENTS_STORE_NAME, 'readonly');
    const request = transaction.objectStore(PAPER_ATTACHMENTS_STORE_NAME).get(paperId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(new Error('Could not load the working-paper file.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(new Error('Could not load the working-paper file.'));
    };
  });
}

async function deletePaperAttachment(paperId) {
  const database = await openDocFlowDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PAPER_ATTACHMENTS_STORE_NAME, 'readwrite');
    transaction.objectStore(PAPER_ATTACHMENTS_STORE_NAME).delete(paperId);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error('The working-paper file could not be deleted.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error('The working-paper file could not be deleted.'));
    };
  });
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDate(dateString) {
  if (!dateString) return 'Not set';
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime())
    ? 'Not set'
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatBudget(value) {
  if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) return 'Not set';
  return `RM ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isUpcomingMeeting(meeting) {
  return meeting.meetingDate >= getLocalDateString();
}

function removeSeedRecords() {
  const papers = getPapers();
  const userPapers = papers.filter((paper) => {
    return !seededPaperRecords.has(`${paper.id}|${paper.title}`);
  });
  if (userPapers.length !== papers.length) setPapers(userPapers);
}

function showMessage(el, text, type = 'info') {
  if (!el) return;
  el.textContent = text;
  el.className = `form-message ${type}`;
}

function confirmAction(message, heading = 'Please confirm', acceptLabel = 'Continue', tone = 'default') {
  let dialog = document.getElementById('actionConfirmationDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'actionConfirmationDialog';
    dialog.className = 'confirmation-dialog';
    dialog.setAttribute('aria-labelledby', 'confirmationTitle');
    dialog.setAttribute('aria-describedby', 'confirmationMessage');
    dialog.innerHTML = `
      <div class="confirmation-icon" aria-hidden="true">?</div>
      <p class="confirmation-eyebrow">DocFlow confirmation</p>
      <h2 id="confirmationTitle"></h2>
      <p id="confirmationMessage" class="confirmation-message"></p>
      <div class="confirmation-actions">
        <button type="button" class="btn btn-secondary btn-ghost" data-confirm="cancel">Cancel</button>
        <button type="button" class="btn btn-primary" data-confirm="accept">Continue</button>
      </div>
    `;
    document.body.append(dialog);
  }

  const title = dialog.querySelector('#confirmationTitle');
  const description = dialog.querySelector('#confirmationMessage');
  const cancelButton = dialog.querySelector('[data-confirm="cancel"]');
  const acceptButton = dialog.querySelector('[data-confirm="accept"]');
  title.textContent = heading;
  description.textContent = message;
  acceptButton.textContent = acceptLabel;
  dialog.classList.toggle('confirmation-dialog-danger', tone === 'danger');

  return new Promise((resolve) => {
    const finish = (confirmed) => {
      dialog.close();
      cancelButton.removeEventListener('click', cancel);
      acceptButton.removeEventListener('click', accept);
      dialog.removeEventListener('cancel', cancelDialog);
      resolve(confirmed);
    };
    const cancel = () => finish(false);
    const accept = () => finish(true);
    const cancelDialog = (event) => {
      event.preventDefault();
      finish(false);
    };

    cancelButton.addEventListener('click', cancel);
    acceptButton.addEventListener('click', accept);
    dialog.addEventListener('cancel', cancelDialog);
    dialog.showModal();
    cancelButton.focus();
  });
}

function initIdleLogout() {
  const idleTimeout = 60_000;
  const warningTimeout = 30_000;
  const dialog = document.createElement('dialog');
  dialog.id = 'idleLogoutDialog';
  dialog.className = 'confirmation-dialog';
  dialog.setAttribute('aria-labelledby', 'idleLogoutTitle');
  dialog.setAttribute('aria-describedby', 'idleLogoutMessage');
  dialog.innerHTML = `
    <div class="confirmation-icon" aria-hidden="true">!</div>
    <p class="confirmation-eyebrow">Session timeout</p>
    <h2 id="idleLogoutTitle">Are you still there?</h2>
    <p id="idleLogoutMessage" class="confirmation-message" role="timer" aria-live="off"></p>
    <div class="confirmation-actions">
      <button type="button" class="btn btn-primary" data-stay-logged-in>Stay logged in</button>
    </div>
  `;
  document.body.append(dialog);

  const message = dialog.querySelector('#idleLogoutMessage');
  const stayLoggedInButton = dialog.querySelector('[data-stay-logged-in]');
  let idleTimer;
  let logoutTimer;
  let countdownTimer;
  let logoutAt;

  function clearTimers() {
    window.clearTimeout(idleTimer);
    window.clearTimeout(logoutTimer);
    window.clearInterval(countdownTimer);
  }

  function logout() {
    clearTimers();
    clearSession();
    window.location.href = 'index.html';
  }

  function updateCountdown() {
    const secondsRemaining = Math.max(1, Math.ceil((logoutAt - Date.now()) / 1000));
    message.textContent = `You will be automatically logged out in ${secondsRemaining} second${secondsRemaining === 1 ? '' : 's'} unless you stay logged in.`;
  }

  function showWarning() {
    logoutAt = Date.now() + warningTimeout;
    updateCountdown();
    dialog.showModal();
    countdownTimer = window.setInterval(updateCountdown, 1000);
    logoutTimer = window.setTimeout(logout, warningTimeout);
  }

  function resetIdleTimer() {
    clearTimers();
    if (dialog.open) dialog.close();
    idleTimer = window.setTimeout(showWarning, idleTimeout);
  }

  function handleActivity(event) {
    if (dialog.open && dialog.contains(event.target)) return;
    resetIdleTimer();
  }

  stayLoggedInButton.addEventListener('click', resetIdleTimer);
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  ['pointerdown', 'pointermove', 'keydown', 'input', 'change', 'touchstart', 'wheel'].forEach((eventName) => {
    document.addEventListener(eventName, handleActivity, { passive: true });
  });
  document.addEventListener('scroll', handleActivity, { capture: true, passive: true });
  resetIdleTimer();
}

function redirectRolePage(role) {
  window.location.href = rolePages[role] || 'index.html';
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return entities[character];
  });
}

function getStatusClass(status) {
  const normalizedStatus = (status || 'Draft').toLowerCase();
  if (normalizedStatus === 'amend') return 'amend';
  if (normalizedStatus === 'submitted') return 'submitted';
  if (normalizedStatus === 'approved') return 'approved';
  if (normalizedStatus === 'under review') return 'review';
  if (normalizedStatus === 'rejected') return 'rejected';
  return normalizedStatus || 'draft';
}

function getStatusCount(papers, status) {
  return papers.filter((paper) => paper.status === status).length;
}

async function validatePaperAttachment(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const signatures = {
    doc: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
    docx: [0x50, 0x4b, 0x03, 0x04],
    jpeg: [0xff, 0xd8, 0xff],
    jpg: [0xff, 0xd8, 0xff],
    png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    pdf: [0x25, 0x50, 0x44, 0x46, 0x2d],
    xls: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
    xlsx: [0x50, 0x4b, 0x03, 0x04]
  };
  const signature = signatures[extension];
  if (!signature) {
    return 'Choose a Word, JPEG, PNG, PDF, or Excel file in an allowed format.';
  }

  let header;
  try {
    header = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
  } catch {
    return 'Could not read the selected file. Please try again.';
  }

  if (!signature.every((byte, index) => header[index] === byte)) {
    return 'The selected file content does not match its file type.';
  }
  return '';
}

function setCount(id, count) {
  const element = document.getElementById(id);
  if (element) element.textContent = String(count);
}

function getPaperDetails(paper, actor = '') {
  const history = Array.isArray(paper.history) ? paper.history : [];
  const activity = history.length
    ? `<p><strong>Activity:</strong> ${history.map((item) => {
        const note = item.note ? ` — ${escapeHTML(item.note)}` : '';
        return `${escapeHTML(item.status)} (${escapeHTML(item.actor || 'User')}, ${escapeHTML(new Date(item.at).toLocaleString())})${note}`;
      }).join('<br>')}</p>`
    : '';
  const notes = Array.isArray(paper.notes) ? paper.notes : [];
  const notesSection = actor
    ? `
      <section class="paper-notes" aria-labelledby="paperNotesTitle">
        <h5 id="paperNotesTitle">Notes</h5>
        ${notes.length
          ? `<ul class="paper-note-list">${[...notes].reverse().map((item) => `
            <li class="paper-note">
              <strong>${escapeHTML(item.actor || 'User')}</strong>
              <time>${escapeHTML(new Date(item.at).toLocaleString())}</time>
              <p>${escapeHTML(item.note)}</p>
            </li>
          `).join('')}</ul>`
          : '<p class="paper-notes-empty">No notes yet.</p>'}
        <form class="paper-note-form">
          <label for="paperNoteInput">Add a note for the other review team</label>
          <textarea id="paperNoteInput" name="note" rows="3" maxlength="1000" required placeholder="Write a note for the Secretariat or Committee..."></textarea>
          <div class="paper-note-form-actions">
            <small>Notes are shared with the Secretariat and Committee.</small>
            <button type="submit" class="mini-btn">Save note</button>
          </div>
        </form>
      </section>
    `
    : '';
  const attachment = paper.attachment?.fileName
    ? `<p><strong>Attachment:</strong> <button type="button" class="mini-btn secondary download-paper-attachment" data-id="${escapeHTML(paper.id)}" aria-label="Download attachment: ${escapeHTML(paper.attachment.fileName)}">${escapeHTML(paper.attachment.fileName)}</button></p>`
    : '';
  const reviewRemarks = paper.remarks
    ? `<p><strong>Review remarks:</strong> ${escapeHTML(paper.remarks)}</p>`
    : '';

  return `
    <h4>${escapeHTML(paper.title)}</h4>
    <p><strong>Department:</strong> ${escapeHTML(paper.department || '—')}</p>
    <p><strong>Meeting:</strong> ${escapeHTML(paper.meeting || '—')}</p>
    <p><strong>Meeting date:</strong> ${escapeHTML(formatDate(paper.meetingDate))}</p>
    <p><strong>Working-paper deadline:</strong> ${escapeHTML(formatDate(paper.submissionDeadline))}</p>
    <p><strong>Start date:</strong> ${escapeHTML(formatDate(paper.startDate))}</p>
    <p><strong>End date:</strong> ${escapeHTML(formatDate(paper.endDate))}</p>
    <p><strong>Estimated budget:</strong> ${escapeHTML(formatBudget(paper.estimatedBudget))}</p>
    <p><strong>Target participants:</strong> ${escapeHTML(paper.targetParticipants ?? 'Not set')}</p>
    <p><strong>Location:</strong> ${escapeHTML(paper.location || '—')}</p>
    <p><strong>Person-in-charge assigned:</strong> ${escapeHTML(paper.owner || '—')}</p>
    <p><strong>Submitted on:</strong> ${escapeHTML(formatDate(paper.date))}</p>
    <p><strong>Summary:</strong> ${escapeHTML(paper.summary || 'No summary provided.')}</p>
    ${attachment}
    ${reviewRemarks}
    ${activity}
    ${notesSection}
  `;
}

function getPaperReviewActions(paper, actor) {
  const actionButtons = actor === 'Secretariat' && paper.status === 'Submitted'
    ? `
      <button type="button" class="btn btn-primary" data-review-action="forward">Approve</button>
      <button type="button" class="btn btn-secondary btn-ghost" data-review-action="amend">Return for changes</button>
    `
    : actor === 'Committee' && paper.status === 'Under Review'
      ? `
        <button type="button" class="btn btn-primary" data-review-action="approve">Approve</button>
        <button type="button" class="btn btn-secondary btn-ghost" data-review-action="amend">Request changes</button>
      `
      : '';
  if (!actionButtons) return '';

  return `
    <section class="paper-review-section" aria-label="Review actions">
      <div class="paper-review-actions">${actionButtons}</div>
      <form class="paper-amendment-form" hidden>
        <label for="paperAmendmentNote">Changes requested</label>
        <textarea id="paperAmendmentNote" name="amendmentNote" rows="3" required placeholder="Explain what needs to be updated..."></textarea>
        <div class="paper-review-actions">
          <button type="submit" class="btn btn-primary">Reject</button>
          <button type="button" class="btn btn-secondary btn-ghost" data-cancel-amendment>Cancel</button>
        </div>
      </form>
    </section>
  `;
}

function renderPaperEntry(paper, actions = '') {
  return `
    <div class="paper-entry">
      <div class="list-item review-item">
        <div>
          <div class="paper-entry-heading">
            <strong>${escapeHTML(paper.title)}</strong>
            <span class="status ${getStatusClass(paper.status)}">${escapeHTML(paper.status || 'Draft')}</span>
          </div>
          <small>${escapeHTML(paper.department || 'General')} · ${escapeHTML(paper.meeting || 'General Meeting')} · ${escapeHTML(paper.owner || 'KHTC Staff')}</small>
        </div>
        <div class="review-actions">
          <button type="button" class="mini-btn display-paper-btn" data-id="${escapeHTML(paper.id)}">Details</button>
          ${actions}
        </div>
      </div>
    </div>
  `;
}

function refreshPaperDetailsDialog(dialog, paper, actor) {
  dialog.dataset.paperId = paper.id;
  dialog.dataset.actor = actor;
  dialog.querySelector('#paperDetailsContent').innerHTML = `${getPaperDetails(paper, actor)}${getPaperReviewActions(paper, actor)}`;
}

function bindPaperDetails(container, actor = '') {
  let dialog = document.getElementById('paperDetailsDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'paperDetailsDialog';
    dialog.className = 'paper-details-dialog';
    dialog.setAttribute('aria-labelledby', 'paperDetailsTitle');
    dialog.innerHTML = `
      <div class="paper-details-dialog-head">
        <h2 id="paperDetailsTitle">Working paper details</h2>
        <button type="button" class="mini-btn secondary paper-details-close">Close</button>
      </div>
      <div id="paperDetailsContent" class="paper-detail-panel"></div>
    `;
    document.body.append(dialog);
    dialog.querySelector('.paper-details-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.querySelector('#paperDetailsContent').addEventListener('click', async (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest('.download-paper-attachment');
      if (button) {
        try {
          const attachment = await getPaperAttachment(button.dataset.id);
          if (!attachment) throw new Error('The saved working-paper file could not be found.');

          const url = URL.createObjectURL(attachment.file);
          const download = document.createElement('a');
          download.href = url;
          download.download = attachment.fileName;
          download.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
          window.alert(error.message);
        }
        return;
      }

      const actionButton = event.target.closest('[data-review-action], [data-cancel-amendment]');
      if (!actionButton) return;
      if (actionButton.hasAttribute('data-cancel-amendment')) {
        const form = dialog.querySelector('.paper-amendment-form');
        form.hidden = true;
        form.reset();
        dialog.querySelector('.paper-review-section > .paper-review-actions').hidden = false;
        return;
      }
      if (actionButton.dataset.reviewAction === 'amend') {
        const form = dialog.querySelector('.paper-amendment-form');
        form.hidden = false;
        dialog.querySelector('.paper-review-section > .paper-review-actions').hidden = true;
        form.querySelector('textarea').focus();
        return;
      }

      const status = actionButton.dataset.reviewAction === 'forward'
        ? 'Under Review'
        : actionButton.dataset.reviewAction === 'approve'
          ? 'Approved'
          : '';
      if (status && await changePaperStatus(dialog.dataset.paperId, status, dialog.dataset.actor)) {
        dialog.close();
      }
    });
    dialog.querySelector('#paperDetailsContent').addEventListener('submit', async (event) => {
      if (!(event.target instanceof HTMLFormElement)) return;
      event.preventDefault();
      const form = event.target;
      const note = form.elements.note?.value.trim();
      const paperId = dialog.dataset.paperId;
      const actor = dialog.dataset.actor;

      if (form.matches('.paper-note-form')) {
        if (!note) {
          form.elements.note.setCustomValidity('Please enter a note.');
          form.reportValidity();
          form.elements.note.addEventListener('input', () => form.elements.note.setCustomValidity(''), { once: true });
          return;
        }
        const papers = getPapers();
        const paper = papers.find((item) => item.id === paperId);
        if (!paper) {
          window.alert('This working paper could not be found.');
          return;
        }
        paper.notes = Array.isArray(paper.notes) ? paper.notes : [];
        paper.notes.push({ actor, note, at: new Date().toISOString() });
        setPapers(papers);
        updateDashboard(papers);
        refreshPaperDetailsDialog(dialog, paper, actor);
        dialog.querySelector('#paperNoteInput').focus();
        return;
      }

      if (form.matches('.paper-amendment-form')) {
        const amendmentNote = form.elements.amendmentNote.value.trim();
        if (!amendmentNote) {
          form.elements.amendmentNote.setCustomValidity('Please describe the required changes.');
          form.reportValidity();
          form.elements.amendmentNote.addEventListener('input', () => form.elements.amendmentNote.setCustomValidity(''), { once: true });
          return;
        }
        if (await changePaperStatus(paperId, 'Amend', actor, amendmentNote)) dialog.close();
      }
    });
  }

  container.querySelectorAll('.display-paper-btn').forEach((button) => {
    button.addEventListener('click', function () {
      const paper = getPapers().find((item) => item.id === this.dataset.id);
      if (!paper) return;

      refreshPaperDetailsDialog(dialog, paper, actor);
      dialog.showModal();
      dialog.querySelector('.paper-details-close').focus();
    });
  });
}

function showApprovedPapersDialog() {
  let dialog = document.getElementById('approvedPapersDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'approvedPapersDialog';
    dialog.className = 'paper-details-dialog approved-papers-dialog';
    dialog.setAttribute('aria-labelledby', 'approvedPapersTitle');
    dialog.innerHTML = `
      <div class="paper-details-dialog-head">
        <h2 id="approvedPapersTitle">Approved working papers</h2>
        <button type="button" class="mini-btn secondary approved-papers-close">Close</button>
      </div>
      <div id="approvedPapersContent" class="paper-detail-panel approved-papers-content"></div>
    `;
    document.body.append(dialog);
    dialog.querySelector('.approved-papers-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  const approvedPapers = getPapers()
    .filter((paper) => paper.status === 'Approved')
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  const content = dialog.querySelector('#approvedPapersContent');
  content.innerHTML = approvedPapers.length
    ? approvedPapers.map((paper) => renderPaperEntry(paper)).join('')
    : '<div class="empty-state-box">No working papers have been approved yet.</div>';
  bindPaperDetails(content);
  dialog.showModal();
  dialog.querySelector('.approved-papers-close').focus();
}

function renderNotifications(papers) {
  const list = document.getElementById('notificationList');
  const count = document.getElementById('notificationCount');
  if (!list || !count) return;

  const session = getSession();
  const role = session?.roleKey;
  const notifications = getNotificationEntries(papers, role);
  const readIds = getReadNotificationIds(role);
  const unreadCount = notifications.filter(({ id }) => !readIds.has(id)).length;

  count.textContent = String(unreadCount);
  count.hidden = unreadCount === 0;
  count.setAttribute('aria-label', `${unreadCount} unread notifications`);
  const markAllButton = document.getElementById('markAllNotificationsRead');
  if (markAllButton) markAllButton.disabled = unreadCount === 0;
  const unreadNotifications = notifications.filter(({ id }) => !readIds.has(id));
  list.innerHTML = unreadNotifications.length
    ? unreadNotifications.map(({ id, title, status, statusClass }) => `
      <li class="notification-unread">
        <div class="notification-copy">
          <span>${escapeHTML(title)}</span>
          <span class="status ${escapeHTML(statusClass)}">${escapeHTML(status)}</span>
        </div>
        <button type="button" class="notification-mark-read" data-notification-id="${escapeHTML(id)}">
          Mark read
        </button>
      </li>
    `).join('')
    : '<li class="notification-empty">You’re all caught up.</li>';
}

function getNotificationEntries(papers, role) {
  if (!role) return [];

  const actionableStatuses = role === 'secretariat'
    ? ['Submitted', 'Amend', 'Approved']
    : role === 'committee'
      ? ['Under Review']
      : ['Amend', 'Approved', 'Under Review'];
  const paperNotifications = papers
    .filter((paper) => actionableStatuses.includes(paper.status))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((paper) => ({
      id: `${role}:${paper.id}:${paper.status}:${paper.updatedAt || paper.createdAt}`,
      title: paper.title,
      status: paper.status,
      statusClass: getStatusClass(paper.status)
    }));

  if (role !== 'staff') return paperNotifications;

  const today = getLocalDateString();
  const meetingNotifications = getMeetings()
    .filter((meeting) => meeting.paperDeadline >= today)
    .sort((a, b) => a.paperDeadline.localeCompare(b.paperDeadline))
    .map((meeting) => ({
      id: `${role}:meeting:${meeting.id}:${meeting.updatedAt || meeting.createdAt || meeting.paperDeadline}`,
      title: `Working-paper deadline: ${meeting.title}`,
      status: `Due ${formatDate(meeting.paperDeadline)}`,
      statusClass: 'warning'
    }));

  return [...paperNotifications, ...meetingNotifications];
}

function getReadNotificationIds(role) {
  const stored = localStorage.getItem(NOTIFICATION_READ_STORAGE_KEY);
  if (!stored) return new Set();
  const state = JSON.parse(stored);
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('Saved notification read states are invalid.');
  }
  const ids = state[role];
  if (ids === undefined) return new Set();
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
    throw new Error('Saved notification read states are invalid.');
  }
  return new Set(ids);
}

function saveReadNotificationIds(role, readIds) {
  const stored = localStorage.getItem(NOTIFICATION_READ_STORAGE_KEY);
  const state = stored ? JSON.parse(stored) : {};
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('Saved notification read states are invalid.');
  }
  state[role] = [...readIds];
  localStorage.setItem(NOTIFICATION_READ_STORAGE_KEY, JSON.stringify(state));
}

function animateNotificationRemoval(item) {
  if (!item) return Promise.resolve();
  item.classList.add('notification-removing');
  return new Promise((resolve) => window.setTimeout(resolve, 260));
}

async function markNotificationRead(notificationId, button) {
  const role = getSession()?.roleKey;
  if (!role) return;
  button.disabled = true;
  await animateNotificationRemoval(button.closest('li'));
  const readIds = getReadNotificationIds(role);
  readIds.add(notificationId);
  saveReadNotificationIds(role, readIds);
  renderNotifications(getPapers());
}

async function markAllNotificationsRead() {
  const role = getSession()?.roleKey;
  if (!role) return;
  const list = document.getElementById('notificationList');
  const button = document.getElementById('markAllNotificationsRead');
  if (button) button.disabled = true;
  const items = Array.from(list?.querySelectorAll('li.notification-unread') || []);
  items.forEach((item) => item.classList.add('notification-removing'));
  await new Promise((resolve) => window.setTimeout(resolve, 260));

  const papers = getPapers();
  const readIds = getReadNotificationIds(role);
  getNotificationEntries(papers, role).forEach(({ id }) => readIds.add(id));
  saveReadNotificationIds(role, readIds);
  renderNotifications(papers);
}

function initNotificationControls() {
  const list = document.getElementById('notificationList');
  const markAllButton = document.getElementById('markAllNotificationsRead');
  if (list) {
    list.addEventListener('click', (event) => {
      const button = event.target.closest('.notification-mark-read');
      if (button && !button.disabled) markNotificationRead(button.dataset.notificationId, button);
    });
  }
  if (markAllButton) markAllButton.addEventListener('click', markAllNotificationsRead);
}

function updateDashboard(papers) {
  renderNotifications(papers);
  renderStaffDashboard(papers);
  renderStaffMeetings();
  renderCommitteeDashboard(papers);
  renderSecretariatDashboard(papers);
  renderSecretariatMeetings();
  renderApprovedPaperOptions(papers);
  renderMeetingMinutes();
  renderManageWorkingPapers(papers);
}

function renderApprovedPaperOptions(papers = getPapers()) {
  const select = document.getElementById('minutesPaper');
  if (!select) return;
  const selectedId = select.value;
  const approvedPapers = papers.filter((paper) => paper.status === 'Approved');
  select.innerHTML = '<option value="">Select an approved paper</option>' + approvedPapers.map((paper) => `
    <option value="${escapeHTML(paper.id)}">${escapeHTML(paper.title)}${paper.meeting ? ` — ${escapeHTML(paper.meeting)}` : ''}</option>
  `).join('');
  if (approvedPapers.some((paper) => paper.id === selectedId)) select.value = selectedId;
}

async function renderMeetingMinutes() {
  const container = document.getElementById('minutesList');
  if (!container) return;

  const renderVersion = ++minutesRenderVersion;
  const query = document.getElementById('minutesSearch').value.trim().toLocaleLowerCase();
  container.innerHTML = '<div class="empty-state-box">Loading meeting minutes…</div>';
  try {
    const [minutes, papers] = await Promise.all([getMeetingMinutes(), Promise.resolve(getPapers())]);
    if (renderVersion !== minutesRenderVersion) return;
    const paperById = new Map(papers.map((paper) => [paper.id, paper]));
    const results = minutes
      .map((minute) => ({ minute, paper: paperById.get(minute.paperId) }))
      .filter(({ minute, paper }) => {
        const searchableText = `${minute.fileName} ${minute.paperTitle} ${minute.meeting || ''} ${paper?.title || ''}`.toLocaleLowerCase();
        return searchableText.includes(query);
      })
      .sort((a, b) => b.minute.uploadedAt.localeCompare(a.minute.uploadedAt));

    container.innerHTML = results.length
      ? results.map(({ minute, paper }) => `
        <div class="list-item minutes-item">
          <div class="minutes-file-details">
            <strong>${escapeHTML(minute.fileName)}</strong>
            <small>${escapeHTML(paper?.title || minute.paperTitle)}${minute.meeting ? ` · ${escapeHTML(minute.meeting)}` : ''}</small>
            <small>Uploaded ${escapeHTML(new Date(minute.uploadedAt).toLocaleString())}</small>
          </div>
          <div class="review-actions">
            <button type="button" class="mini-btn download-minute-btn" data-id="${escapeHTML(minute.id)}">Download</button>
            <button type="button" class="mini-btn secondary delete-minute-btn" data-id="${escapeHTML(minute.id)}">Delete</button>
          </div>
        </div>
      `).join('')
      : `<div class="empty-state-box">${query ? 'No meeting minutes match your search.' : 'No minutes uploaded yet. Minutes can be uploaded after a paper is approved.'}</div>`;

    container.querySelectorAll('.download-minute-btn').forEach((button) => {
      button.addEventListener('click', () => downloadMeetingMinute(button.dataset.id));
    });
    container.querySelectorAll('.delete-minute-btn').forEach((button) => {
      button.addEventListener('click', () => removeMeetingMinute(button.dataset.id));
    });
  } catch (error) {
    if (renderVersion !== minutesRenderVersion) return;
    container.innerHTML = `<div class="empty-state-box">${escapeHTML(error.message)}</div>`;
  }
}

async function downloadMeetingMinute(minuteId) {
  try {
    const minute = (await getMeetingMinutes()).find((item) => item.id === minuteId);
    if (!minute) return;
    const url = URL.createObjectURL(minute.file);
    const link = document.createElement('a');
    link.href = url;
    link.download = minute.fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showMessage(document.getElementById('minutesUploadMessage'), error.message, 'error');
  }
}

async function removeMeetingMinute(minuteId) {
  try {
    const minute = (await getMeetingMinutes()).find((item) => item.id === minuteId);
    if (!minute || !await confirmAction(`Delete "${minute.fileName}" from the saved meeting minutes?`, 'Delete minutes?')) return;
    await deleteMeetingMinute(minuteId);
    renderMeetingMinutes();
  } catch (error) {
    showMessage(document.getElementById('minutesUploadMessage'), error.message, 'error');
  }
}

function getCommitteeMinutesDialog() {
  let dialog = document.getElementById('committeeMinutesDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'committeeMinutesDialog';
    dialog.className = 'paper-details-dialog committee-minutes-dialog';
    dialog.setAttribute('aria-labelledby', 'committeeMinutesTitle');
    dialog.innerHTML = `
      <div class="paper-details-dialog-head">
        <h2 id="committeeMinutesTitle">Meeting minutes</h2>
        <button type="button" class="mini-btn secondary committee-minutes-close">Close</button>
      </div>
      <div id="committeeMinutesPreview" class="committee-minutes-preview"></div>
    `;
    document.body.append(dialog);
    dialog.querySelector('.committee-minutes-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (committeeMinutePreviewUrl) URL.revokeObjectURL(committeeMinutePreviewUrl);
      committeeMinutePreviewUrl = '';
      dialog.querySelector('#committeeMinutesPreview').replaceChildren();
    });
  }
  return dialog;
}

async function viewCommitteeMinute(minuteId) {
  const session = getSession();
  if (session?.roleKey !== 'committee' || session.username !== 'committee1') return;
  const dialog = getCommitteeMinutesDialog();

  try {
    const minute = (await getMeetingMinutes()).find((item) => item.id === minuteId);
    if (!minute) throw new Error('The saved meeting minutes could not be found.');

    const preview = dialog.querySelector('#committeeMinutesPreview');
    preview.replaceChildren();
    dialog.querySelector('#committeeMinutesTitle').textContent = `Meeting minutes: ${minute.fileName}`;
    if (committeeMinutePreviewUrl) URL.revokeObjectURL(committeeMinutePreviewUrl);
    committeeMinutePreviewUrl = '';

    const isPdf = minute.file.type === 'application/pdf' || /\.pdf$/i.test(minute.fileName);
    if (isPdf) {
      committeeMinutePreviewUrl = URL.createObjectURL(minute.file);
      const frame = document.createElement('iframe');
      frame.className = 'committee-minute-frame';
      frame.title = `Meeting minutes: ${minute.fileName}`;
      frame.src = committeeMinutePreviewUrl;
      preview.append(frame);
    } else {
      const message = document.createElement('p');
      message.textContent = 'This Word document cannot be previewed in the browser. Download it to read the minutes.';
      const downloadButton = document.createElement('button');
      downloadButton.type = 'button';
      downloadButton.className = 'btn btn-primary';
      downloadButton.textContent = 'Download minutes';
      downloadButton.addEventListener('click', () => downloadMeetingMinute(minute.id));
      preview.append(message, downloadButton);
    }

    dialog.showModal();
    dialog.querySelector('.committee-minutes-close').focus();
  } catch (error) {
    window.alert(error.message);
  }
}

function initMeetingMinutes() {
  const form = document.getElementById('minutesUploadForm');
  if (!form) return;
  const fileInput = document.getElementById('minutesFile');
  const message = document.getElementById('minutesUploadMessage');
  const search = document.getElementById('minutesSearch');

  search.addEventListener('input', renderMeetingMinutes);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const file = fileInput.files[0];
    const paper = getPapers().find((item) => item.id === document.getElementById('minutesPaper').value && item.status === 'Approved');
    if (!paper) {
      showMessage(message, 'Select an approved working paper before uploading minutes.', 'error');
      return;
    }

    const extension = file.name.split('.').pop().toLowerCase();
    const allowedTypes = {
      pdf: ['application/pdf', 'application/x-pdf'],
      doc: ['application/msword'],
      docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
    };
    if (!Object.hasOwn(allowedTypes, extension) || (file.type && !allowedTypes[extension].includes(file.type))) {
      showMessage(message, 'Only PDF (.pdf) and Word (.doc or .docx) files can be uploaded.', 'error');
      fileInput.value = '';
      return;
    }
    let fileHeader;
    try {
      fileHeader = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    } catch {
      showMessage(message, 'Could not read the selected file. Please try again.', 'error');
      return;
    }
    const hasHeader = (signature) => signature.every((byte, index) => fileHeader[index] === byte);
    const validFileContent = extension === 'pdf'
      ? hasHeader([0x25, 0x50, 0x44, 0x46, 0x2d])
      : extension === 'doc'
        ? hasHeader([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
        : hasHeader([0x50, 0x4b, 0x03, 0x04]);
    if (!validFileContent) {
      showMessage(message, 'The selected file content does not match a valid PDF or Word document.', 'error');
      fileInput.value = '';
      return;
    }

    const minute = {
      id: `MIN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      paperId: paper.id,
      paperTitle: paper.title,
      meeting: paper.meeting || '',
      fileName: file.name,
      file,
      uploadedAt: new Date().toISOString()
    };
    try {
      await saveMeetingMinute(minute);
      form.reset();
      showMessage(message, 'Meeting minutes uploaded and saved in this browser.', 'success');
      renderMeetingMinutes();
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
}

function renderStaffMeetings() {
  const container = document.getElementById('staffMeetingList');
  if (!container) return;

  renderNotifications(getPapers());
  const meetings = getMeetings()
    .filter(isUpcomingMeeting)
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  container.innerHTML = meetings.length
    ? meetings.map((meeting) => `
      <div class="list-item meeting-item">
        <div>
          <strong>${escapeHTML(meeting.title)}</strong>
          <small>Meeting: ${escapeHTML(formatDate(meeting.meetingDate))} · Paper deadline: ${escapeHTML(formatDate(meeting.paperDeadline))}</small>
        </div>
        <a class="mini-btn" href="create-working-paper.html">Create Working Paper</a>
      </div>
    `).join('')
    : '<div class="empty-state-box">No upcoming meetings have been scheduled yet. The Secretariat will publish meeting dates and paper deadlines here.</div>';
}

function scheduleStaffMeetingRefresh() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const delay = nextMidnight.getTime() - now.getTime() + 50;

  window.setTimeout(() => {
    renderStaffMeetings();
    scheduleStaffMeetingRefresh();
  }, delay);
}

function renderSecretariatMeetings() {
  const container = document.getElementById('secretariatMeetingList');
  if (!container) return;

  const meetings = getMeetings()
    .filter(isUpcomingMeeting)
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  container.innerHTML = meetings.length
    ? meetings.map((meeting) => `
      <div class="list-item meeting-item">
        <div>
          <strong>${escapeHTML(meeting.title)}</strong>
          <small>Meeting: ${escapeHTML(formatDate(meeting.meetingDate))} · Paper deadline: ${escapeHTML(formatDate(meeting.paperDeadline))}</small>
        </div>
        <div class="review-actions">
          <button type="button" class="mini-btn edit-meeting-btn" data-id="${escapeHTML(meeting.id)}">Edit</button>
          <button type="button" class="mini-btn secondary delete-meeting-btn" data-id="${escapeHTML(meeting.id)}">Remove</button>
        </div>
      </div>
    `).join('')
    : '<div class="empty-state-box">No upcoming meetings scheduled.</div>';

  container.querySelectorAll('.edit-meeting-btn').forEach((button) => {
    button.addEventListener('click', () => editMeeting(button.dataset.id));
  });
  container.querySelectorAll('.delete-meeting-btn').forEach((button) => {
    button.addEventListener('click', () => deleteMeeting(button.dataset.id));
  });
}

function initMeetingScheduler() {
  const form = document.getElementById('meetingScheduleForm');
  if (!form) return;

  const dateInput = document.getElementById('meetingDate');
  const deadlineInput = document.getElementById('paperDeadline');
  const message = document.getElementById('meetingScheduleMessage');
  const submitButton = document.getElementById('saveMeetingBtn');
  const cancelButton = document.getElementById('cancelMeetingEditBtn');

  function resetForm() {
    delete form.dataset.editingMeetingId;
    form.reset();
    submitButton.textContent = 'Add meeting';
    cancelButton.hidden = true;
  }

  cancelButton.addEventListener('click', resetForm);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const title = document.getElementById('meetingTitle').value;
    const meetingDate = dateInput.value;
    const paperDeadline = deadlineInput.value;
    if (paperDeadline > meetingDate) {
      showMessage(message, 'The working-paper deadline must be on or before the meeting date.', 'error');
      return;
    }
    const today = getLocalDateString();
    if (meetingDate < today || paperDeadline < today) {
      showMessage(message, 'Choose today or a future date for both the meeting and its paper deadline.', 'error');
      return;
    }

    const meetings = getMeetings();
    const existing = meetings.find((meeting) => meeting.id === form.dataset.editingMeetingId);
    const meeting = {
      id: existing?.id || `MT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      meetingDate,
      paperDeadline,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const index = meetings.findIndex((item) => item.id === meeting.id);
    if (index >= 0) meetings[index] = meeting;
    else meetings.push(meeting);
    setMeetings(meetings);
    resetForm();
    showMessage(message, existing ? 'Meeting schedule updated.' : 'Meeting added and visible to KHTC Staff.', 'success');
    renderSecretariatMeetings();
    renderStaffMeetings();
    renderMeetingOptions();
  });
}

function editMeeting(meetingId) {
  const meeting = getMeetings().find((item) => item.id === meetingId);
  const form = document.getElementById('meetingScheduleForm');
  if (!meeting || !form) return;

  document.getElementById('meetingTitle').value = meeting.title;
  document.getElementById('meetingDate').value = meeting.meetingDate;
  document.getElementById('paperDeadline').value = meeting.paperDeadline;
  document.getElementById('meetingScheduleForm').dataset.editingMeetingId = meeting.id;
  document.getElementById('saveMeetingBtn').textContent = 'Save changes';
  document.getElementById('cancelMeetingEditBtn').hidden = false;
  document.getElementById('meetingScheduleMessage').textContent = '';
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function deleteMeeting(meetingId) {
  const meetings = getMeetings();
  const filtered = meetings.filter((meeting) => meeting.id !== meetingId);
  if (filtered.length === meetings.length) return;
  setMeetings(filtered);
  renderSecretariatMeetings();
  renderStaffMeetings();
  renderMeetingOptions();
}

function renderMeetingOptions(selectedId = '') {
  const select = document.getElementById('meeting');
  if (!select) return;
  const meetings = getMeetings()
    .filter((meeting) => isUpcomingMeeting(meeting) || meeting.id === selectedId)
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  select.innerHTML = '<option value="">Select a scheduled meeting</option>' + meetings.map((meeting) => `
    <option value="${escapeHTML(meeting.id)}">${escapeHTML(meeting.title)} — ${escapeHTML(formatDate(meeting.meetingDate))}</option>
  `).join('');
  if (selectedId) select.value = selectedId;
  updateMeetingScheduleInfo();
}

function updateMeetingScheduleInfo() {
  const select = document.getElementById('meeting');
  const info = document.getElementById('meetingScheduleInfo');
  if (!select || !info) return;
  const meeting = getMeetings().find((item) => item.id === select.value);
  info.textContent = meeting
    ? `Meeting date: ${formatDate(meeting.meetingDate)} · Working-paper deadline: ${formatDate(meeting.paperDeadline)}`
    : 'Select a scheduled meeting to see its date and paper deadline.';
}

function renderStaffDashboard(papers = getPapers()) {
  const list = document.getElementById('staffPaperList');
  if (!list) return;

  const recent = [...papers].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)).slice(0, 4);
  list.innerHTML = recent.length
    ? recent.map((paper) => `
      <li>
        <div>
          <strong>${escapeHTML(paper.title)}</strong>
          <small>${escapeHTML(paper.department || 'General')} · ${escapeHTML(paper.owner || 'KHTC Staff')}</small>
        </div>
        <span class="status ${getStatusClass(paper.status)}">${escapeHTML(paper.status || 'Draft')}</span>
      </li>
    `).join('')
    : '<li class="empty-state">No working papers yet. Create one to start the review workflow.</li>';

  setCount('submittedCount', papers.filter((paper) => ['Submitted', 'Under Review'].includes(paper.status)).length);
  setCount('pendingCount', papers.filter((paper) => ['Draft', 'Amend'].includes(paper.status)).length);
  setCount('approvedCount', getStatusCount(papers, 'Approved'));
}

async function changePaperStatus(paperId, status, actor, note = '') {
  const papers = getPapers();
  const paperIndex = papers.findIndex((paper) => paper.id === paperId);
  if (paperIndex < 0) return false;
  const paper = papers[paperIndex];

  const confirmations = {
    'Under Review': ['Send to Committee?', `Send "${paper.title}" to the Committee for review?`],
    Approved: ['Approve working paper?', `Approve "${paper.title}"?`],
    Amend: ['Request changes?', `Return "${paper.title}" to the staff member for the requested changes?`]
  };
  if (confirmations[status] && !await confirmAction(confirmations[status][1], confirmations[status][0])) return false;

  const now = new Date().toISOString();
  paper.status = status;
  paper.updatedAt = now;
  paper.remarks = note || paper.remarks || '';
  paper.history = Array.isArray(paper.history) ? paper.history : [];
  paper.history.push({ status, actor, at: now, note });
  if (actor === 'Secretariat') paper.secretariatApproved = status === 'Under Review';
  if (actor === 'Committee') paper.committeeDecision = status;

  setPapers(papers);
  updateDashboard(papers);
  return true;
}

function renderCommitteeDashboard(papers = getPapers()) {
  const container = document.getElementById('committeePaperList');
  if (!container) return;

  const reviewQueue = papers.filter((paper) => paper.status === 'Under Review');
  container.innerHTML = reviewQueue.length
    ? reviewQueue.map((paper) => renderPaperEntry(paper)).join('')
    : '<div class="empty-state-box">No papers are waiting for committee review.</div>';
  bindPaperDetails(container, 'Committee');
  setCount('committeeApprovedCount', getStatusCount(papers, 'Approved'));
  setCount('committeeReturnedCount', getStatusCount(papers, 'Amend'));
  setCount('committeeWaitingCount', reviewQueue.length);
  renderCommitteeApprovedPapers(papers);
}

async function renderCommitteeApprovedPapers(papers = getPapers()) {
  const section = document.getElementById('committeeApprovedSection');
  if (!section) return;

  const renderVersion = ++committeeApprovedRenderVersion;
  const session = getSession();
  if (session?.roleKey !== 'committee') {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  const container = document.getElementById('committeeApprovedPapersList');
  container.innerHTML = '<div class="empty-state-box">Loading approved papers…</div>';
  try {
    const minutes = session.username === 'committee1' ? await getMeetingMinutes() : [];
    if (renderVersion !== committeeApprovedRenderVersion) return;
    const currentSession = getSession();
    if (currentSession?.roleKey !== 'committee') {
      section.hidden = true;
      return;
    }

    const minutesByPaper = new Map();
    if (currentSession.username === 'committee1') {
      [...minutes]
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
        .forEach((minute) => {
          if (!minutesByPaper.has(minute.paperId)) minutesByPaper.set(minute.paperId, minute);
        });
    }
    const approvedPapers = papers
      .filter((paper) => paper.status === 'Approved')
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));

    container.innerHTML = approvedPapers.length
      ? approvedPapers.map((paper) => {
          const minute = minutesByPaper.get(paper.id);
          const minuteAction = currentSession.username !== 'committee1'
            ? ''
            : minute
            ? `<span class="committee-minutes-file">${escapeHTML(minute.fileName)}</span><button type="button" class="mini-btn secondary committee-view-minutes" data-id="${escapeHTML(minute.id)}">View minutes</button>`
            : '<span class="committee-minutes-unavailable">Minutes not uploaded yet</span>';
          return renderPaperEntry(paper, minuteAction);
        }).join('')
      : '<div class="empty-state-box">No approved working papers yet.</div>';

    if (approvedPapers.length) {
      bindPaperDetails(container);
      container.querySelectorAll('.committee-view-minutes').forEach((button) => {
        button.addEventListener('click', () => viewCommitteeMinute(button.dataset.id));
      });
    }
  } catch (error) {
    if (renderVersion === committeeApprovedRenderVersion) {
      container.innerHTML = `<div class="empty-state-box">${escapeHTML(error.message)}</div>`;
    }
  }
}

function renderSecretariatDashboard(papers = getPapers()) {
  const container = document.getElementById('secretariatPaperList');
  if (!container) return;

  const submitted = papers.filter((paper) => paper.status === 'Submitted');
  container.innerHTML = submitted.length
    ? submitted.map((paper) => renderPaperEntry(paper)).join('')
    : '<div class="empty-state-box">No submitted papers are waiting for secretariat review.</div>';
  bindPaperDetails(container, 'Secretariat');
  setCount('secretariatSubmittedCount', submitted.length);
  setCount('secretariatReviewCount', getStatusCount(papers, 'Under Review'));
  setCount('secretariatApprovedCount', getStatusCount(papers, 'Approved'));
}

function renderManageWorkingPapers(papers = getPapers()) {
  const container = document.getElementById('managePaperList');
  if (!container) return;

  const orderedPapers = [...papers].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  container.innerHTML = orderedPapers.length
    ? orderedPapers.map((paper) => {
        const editable = ['Draft', 'Amend'].includes(paper.status);
        const actions = [
          editable
            ? `<a href="create-working-paper.html?id=${encodeURIComponent(paper.id)}" class="mini-btn">${paper.status === 'Amend' ? 'Update paper' : 'Edit draft'}</a>`
            : '',
          paper.status === 'Draft'
            ? `<button type="button" class="mini-btn danger" data-action="delete-draft" data-id="${escapeHTML(paper.id)}">Delete draft</button>`
            : ''
        ].join('');
        return renderPaperEntry(paper, actions);
      }).join('')
    : '<div class="empty-state-box">No working papers have been created. Use Create New to begin.</div>';
  bindPaperDetails(container);

  container.querySelectorAll('[data-action="delete-draft"]').forEach((button) => {
    button.addEventListener('click', async function () {
      const paperId = this.dataset.id;
      const paper = getPapers().find((item) => item.id === paperId && item.status === 'Draft');
      if (!paper) return;

      this.disabled = true;
      const confirmed = await confirmAction(
        `Delete the draft "${paper.title}"? This action cannot be undone.`,
        'Delete draft?',
        'Delete draft',
        'danger'
      );
      if (!confirmed) {
        this.disabled = false;
        return;
      }

      const latestPapers = getPapers();
      const paperIndex = latestPapers.findIndex((item) => item.id === paperId && item.status === 'Draft');
      if (paperIndex < 0) {
        updateDashboard(latestPapers);
        return;
      }

      if (latestPapers[paperIndex].attachment?.fileName) {
        try {
          await deletePaperAttachment(paperId);
        } catch (error) {
          this.disabled = false;
          window.alert(error.message);
          return;
        }
      }

      latestPapers.splice(paperIndex, 1);
      setPapers(latestPapers);
      updateDashboard(latestPapers);
    });
  });
}

function getPaperById(id) {
  return getPapers().find((paper) => paper.id === id) || null;
}

function initLoginPage() {
  const form = document.getElementById('loginForm');
  const message = document.getElementById('loginMessage');
  const forgot = document.getElementById('forgotPassword');

  if (form) {
    form.addEventListener('submit', async function (event) {
      event.preventDefault();

      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;
      if (!username || !password) {
        showMessage(message, 'Please enter both username and password.', 'error');
        return;
      }

      const submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      try {
        const user = authenticateAccount(username, password);
        if (!user) throw new Error('Invalid username or password.');
        setSession(user);
        showMessage(message, 'Sign in successful. Opening your workspace…', 'success');
        setTimeout(() => redirectRolePage(user.roleKey), 400);
      } catch (error) {
        showMessage(message, error.message, 'error');
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  if (forgot) {
    forgot.addEventListener('click', function () {
      window.location.href = 'forgot-password.html';
    });
  }
}

function initForgotPasswordPage() {
  const form = document.getElementById('forgotPasswordForm');
  const message = document.getElementById('resetMessage');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = document.getElementById('resetUsername').value.trim();
    const password = document.getElementById('resetPassword').value;
    const confirmation = document.getElementById('confirmPassword').value;
    if (password.length < 4) {
      showMessage(message, 'Use a password with at least 4 characters.', 'error');
      return;
    }
    if (password !== confirmation) {
      showMessage(message, 'The passwords do not match.', 'error');
      return;
    }

    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
      if (!updateLocalPassword(username, password)) {
        throw new Error('That demo username was not found.');
      }
      showMessage(message, 'Password updated in this browser. You can now sign in with it.', 'success');
      form.reset();
    } catch (error) {
      showMessage(message, error.message, 'error');
    } finally {
      submitButton.disabled = false;
    }
  });
}

function initDashboardPage() {
  const session = getSession();
  if (!session) {
    window.location.href = 'index.html';
    return;
  }

  const userNameEl = document.getElementById('userName');
  const userRoleEl = document.getElementById('userRole');
  const userAvatarEl = document.querySelector('.user-box .avatar');
  const logoutBtn = document.getElementById('logoutBtn');
  const nav = document.querySelector('.nav-links');
  document.querySelectorAll('.approved-metric-trigger').forEach((button) => {
    button.addEventListener('click', showApprovedPapersDialog);
  });
  const displayName = session.name || session.role;
  if (userNameEl) userNameEl.textContent = displayName;
  if (userRoleEl) userRoleEl.textContent = session.role;
  if (userAvatarEl) userAvatarEl.textContent = displayName.charAt(0).toUpperCase();

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      if (!await confirmAction('Are you sure you want to log out of your account?', 'Log out?', 'Log out')) return;
      clearSession();
      window.location.href = 'index.html';
    });
  }

  if (nav) {
    const anchorLinks = Array.from(nav.querySelectorAll('a[href^="#"]'));
    const updateAnchorNavigation = () => {
      if (!window.location.hash) return;
      const activeLink = anchorLinks.find((link) => link.hash === window.location.hash);
      if (!activeLink) return;
      nav.querySelectorAll('a').forEach((link) => {
        link.classList.remove('active');
        link.removeAttribute('aria-current');
      });
      activeLink.classList.add('active');
      activeLink.setAttribute('aria-current', 'location');
    };
    window.addEventListener('hashchange', updateAnchorNavigation);
    updateAnchorNavigation();
  }

  const currentPage = window.location.pathname.split('/').pop();
  const currentRole = currentPage.replace('.html', '');
  const allowedPages = allowedRolePages[session.roleKey] || [];
  if (currentPage !== 'index.html' && !allowedPages.includes(currentRole)) {
    const expectedPage = rolePages[session.roleKey];
    if (expectedPage) {
      window.location.href = expectedPage;
      return;
    }
  }

  initIdleLogout();
  updateDashboard(getPapers());
  if (session.roleKey === 'staff' && currentRole === 'staff') {
    scheduleStaffMeetingRefresh();
    document.addEventListener('visibilitychange', renderStaffMeetings);
  }
  initNotificationControls();
  initMeetingMinutes();
  window.addEventListener('storage', (event) => {
    if (event.key === PAPER_STORAGE_KEY) updateDashboard(getPapers());
    if (event.key === NOTIFICATION_READ_STORAGE_KEY) renderNotifications(getPapers());
    if (event.key === MEETING_STORAGE_KEY) {
      renderStaffMeetings();
      renderSecretariatMeetings();
      renderMeetingOptions();
    }
    if (event.key === STORAGE_KEY && !getSession()) window.location.href = 'index.html';
  });
  initMeetingScheduler();
}

function initWorkingPaperForm() {
  const session = getSession();
  if (!session) {
    window.location.href = 'index.html';
    return;
  }

  const form = document.getElementById('workingPaperForm');
  const message = document.getElementById('formMessage');
  const saveDraftBtn = document.getElementById('saveDraftBtn');
  const fileInput = document.getElementById('paperAttachment');
  const fileInfo = document.getElementById('paperAttachmentInfo');
  if (!form) return;

  const params = new URLSearchParams(window.location.search);
  const editId = params.get('id');
  const existingPaper = editId ? getPaperById(editId) : null;
  if (editId && !existingPaper) {
    showMessage(message, 'This working paper could not be found. It may have been removed.', 'error');
    form.hidden = true;
    return;
  }

  renderMeetingOptions(existingPaper?.meetingId || '');
  const meetingSelect = document.getElementById('meeting');
  if (existingPaper?.meetingId) meetingSelect.value = existingPaper.meetingId;
  meetingSelect.addEventListener('change', updateMeetingScheduleInfo);
  const startDateInput = document.getElementById('startDate');
  const endDateInput = document.getElementById('endDate');
  const updateEndDateMinimum = () => {
    endDateInput.min = startDateInput.value;
  };
  startDateInput.addEventListener('change', updateEndDateMinimum);
  updateEndDateMinimum();

  const editableStatus = existingPaper ? ['Draft', 'Amend'].includes(existingPaper.status) : true;
  if (existingPaper) {
    document.getElementById('paperTitle').value = existingPaper.title || '';
    document.getElementById('department').value = existingPaper.department || '';
    document.getElementById('owner').value = existingPaper.owner || '';
    document.getElementById('estimatedBudget').value = existingPaper.estimatedBudget ?? '';
    startDateInput.value = existingPaper.startDate || '';
    endDateInput.value = existingPaper.endDate || '';
    updateEndDateMinimum();
    document.getElementById('targetParticipants').value = existingPaper.targetParticipants ?? '';
    document.getElementById('location').value = existingPaper.location || '';
    document.getElementById('summary').value = existingPaper.summary || '';
    if (existingPaper.attachment?.fileName && fileInfo) {
      fileInfo.textContent = `Current file: ${existingPaper.attachment.fileName}. Select a new file to replace it.`;
    }
  } else {
    document.getElementById('owner').value = session.name || session.role;
  }

  fileInput.addEventListener('change', async function () {
    const file = this.files[0];
    if (!file) {
      fileInfo.textContent = existingPaper?.attachment?.fileName
        ? `Current file: ${existingPaper.attachment.fileName}. Select a new file to replace it.`
        : 'Optional. Allowed: Word (.doc, .docx), JPEG, PNG, PDF, and Excel (.xls, .xlsx).';
      return;
    }

    const validationError = await validatePaperAttachment(file);
    if (validationError) {
      showMessage(message, validationError, 'error');
      this.value = '';
      fileInfo.textContent = existingPaper?.attachment?.fileName
        ? `Current file: ${existingPaper.attachment.fileName}. Select a new file to replace it.`
        : 'Optional. Allowed: Word (.doc, .docx), JPEG, PNG, PDF, and Excel (.xls, .xlsx).';
      return;
    }

    fileInfo.textContent = `Selected file: ${file.name}. It will be saved with the working paper.`;
    showMessage(message, 'File type accepted. It will be saved with the working paper.', 'info');
  });

  if (!editableStatus) {
    Array.from(form.elements).forEach((field) => {
      if (field.tagName !== 'BUTTON') field.disabled = true;
    });
    if (saveDraftBtn) saveDraftBtn.style.display = 'none';
    showMessage(message, 'This paper cannot be edited while it is under review or after a decision. It must be returned for changes first.', 'info');
    return;
  }

  async function savePaper(requestedStatus) {
    if (!form.reportValidity()) return;

    const selectedFile = fileInput.files[0];
    if (selectedFile) {
      const validationError = await validatePaperAttachment(selectedFile);
      if (validationError) {
        showMessage(message, validationError, 'error');
        return;
      }
    }

    const meeting = getMeetings().find((item) => item.id === meetingSelect.value);
    if (!meeting) {
      showMessage(message, 'Select a currently scheduled meeting before saving this working paper.', 'error');
      return;
    }
    if (requestedStatus === 'Submitted') {
      const today = getLocalDateString();
      if (today > meeting.paperDeadline) {
        showMessage(message, `The submission deadline for ${meeting.title} was ${formatDate(meeting.paperDeadline)}. Choose another meeting or contact the Secretariat.`, 'error');
        return;
      }
      if (today > meeting.meetingDate) {
        showMessage(message, 'This meeting has already taken place. Choose an upcoming meeting.', 'error');
        return;
      }
      const title = document.getElementById('paperTitle').value.trim();
      if (!await confirmAction(`Submit "${title}" to the Secretariat for review?`, 'Submit working paper?')) return;
    }

    const now = new Date().toISOString();
    const originalStatus = existingPaper?.status;
    const finalStatus = requestedStatus === 'Submitted' ? 'Submitted' : (originalStatus || 'Draft');
    const paper = {
      ...existingPaper,
      id: existingPaper ? existingPaper.id : `WP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: document.getElementById('paperTitle').value.trim(),
      department: document.getElementById('department').value,
      meeting: meeting.title,
      meetingId: meeting.id,
      meetingDate: meeting.meetingDate,
      submissionDeadline: meeting.paperDeadline,
      owner: document.getElementById('owner').value.trim(),
      estimatedBudget: Number(document.getElementById('estimatedBudget').value),
      startDate: startDateInput.value,
      endDate: endDateInput.value,
      targetParticipants: Number(document.getElementById('targetParticipants').value),
      location: document.getElementById('location').value.trim(),
      date: requestedStatus === 'Submitted' ? getLocalDateString() : (existingPaper?.date || ''),
      submittedAt: requestedStatus === 'Submitted' ? now : (existingPaper?.submittedAt || ''),
      summary: document.getElementById('summary').value.trim(),
      remarks: requestedStatus === 'Submitted' ? '' : (existingPaper?.remarks || ''),
      attachment: selectedFile
        ? { fileName: selectedFile.name }
        : (existingPaper?.attachment || null),
      status: finalStatus,
      secretariatApproved: false,
      createdBy: existingPaper?.createdBy || session.username,
      createdAt: existingPaper?.createdAt || now,
      updatedAt: now,
      history: Array.isArray(existingPaper?.history) ? [...existingPaper.history] : []
    };
    delete paper.priority;
    if (requestedStatus !== originalStatus) {
      paper.history.push({ status: finalStatus, actor: session.role, at: now, note: '' });
    }

    const papers = getPapers();
    const index = papers.findIndex((item) => item.id === paper.id);
    if (index >= 0) papers[index] = paper;
    else papers.unshift(paper);

    if (selectedFile) {
      try {
        await savePaperAttachment(paper.id, selectedFile);
      } catch (error) {
        showMessage(message, error.message, 'error');
        return;
      }
    }
    setPapers(papers);

    if (requestedStatus === 'Draft') {
      window.alert('Successfully Saved');
    }

    showMessage(
      message,
      finalStatus === 'Draft'
        ? 'Draft saved. You can return to edit it at any time.'
        : 'Working paper submitted to the Secretariat for review.',
      'success'
    );

    if (finalStatus === 'Submitted') {
      window.setTimeout(() => {
        window.location.href = existingPaper ? 'manage-working-papers.html' : 'staff.html';
      }, 700);
    }
  }

  if (saveDraftBtn) {
    saveDraftBtn.addEventListener('click', () => savePaper('Draft'));
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    savePaper('Submitted');
  });
}

document.addEventListener('DOMContentLoaded', function () {
  removeSeedRecords();

  if (document.body.classList.contains('auth-page')) initLoginPage();
  if (document.body.classList.contains('forgot-password-page')) initForgotPasswordPage();
  if (document.body.classList.contains('dashboard-page')) initDashboardPage();
  if (document.body.classList.contains('form-page')) initWorkingPaperForm();
});
