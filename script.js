import { firebaseConfig } from './config.js'; // Import your Firebase config from the new file

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getFirestore, doc, setDoc, onSnapshot, deleteDoc, collection, addDoc, query, orderBy } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let userTasks = [];
let unsubscribeUserTasks = null;
let progressChart = null;
let chartInitialized = false;

// --- Global element references (important for consistent access across functions) ---
let authModal, quickAddTaskModal, myTasksModal, modalBackdrop;
let emailInput, passwordInput;
let quickTaskDescriptionInput, quickTaskHourSelect, quickTaskPrioritySelect;
let newTaskTemplateInput, myTasksList;
let plannerBody;

// This array will hold references to all modals for consistent backdrop management
const allModalElements = [];

document.addEventListener('DOMContentLoaded', () => {
  // --- Assign DOM elements to global variables ---
  authModal = document.getElementById('authModal');
  quickAddTaskModal = document.getElementById('quickAddTaskModal');
  myTasksModal = document.getElementById('myTasksModal');
  modalBackdrop = document.getElementById('modalBackdrop');
  emailInput = document.getElementById('email');
  passwordInput = document.getElementById('password');
  quickTaskDescriptionInput = document.getElementById('quick-task-description');
  quickTaskHourSelect = document.getElementById('quick-task-hour');
  quickTaskPrioritySelect = document.getElementById('quick-task-priority');
  newTaskTemplateInput = document.getElementById('newTaskTemplateInput');
  myTasksList = document.getElementById('myTasksList');
  plannerBody = document.getElementById('planner-body');

  // Populate allModalElements array with actual DOM elements
  allModalElements.push(authModal, quickAddTaskModal, myTasksModal);
  // --- End global element assignment ---


  const authError = document.getElementById('authError');
  const authLoading = document.getElementById('authLoading');
  const loginBtn = document.getElementById('login-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const userStatus = document.getElementById('user-status');
  const notLoggedInMessage = document.getElementById('not-logged-in-message');
  const datePicker = document.getElementById('date-picker');
  const dateDisplay = document.getElementById('date-display');
  const progressText = document.getElementById('progress-text');
  const periodStatus = document.getElementById('period-status');
  const resetDayBtn = document.getElementById('reset-day');
  const periodSelector = document.getElementById('period-selector');
  const progressTitle = document.getElementById('progress-title');
  const quickAddTaskBtn = document.getElementById('quick-add-task-btn');
  const manageTasksBtn = document.getElementById('manage-tasks-btn');

  const darkModeToggle = document.getElementById('dark-mode-toggle');

  // --- Dark Mode Logic ---
  function applyDarkMode(isEnabled) {
    if (isEnabled) {
      document.body.classList.add('dark-mode');
      darkModeToggle.innerHTML = '<i class="fas fa-sun"></i> Light Mode';
    } else {
      document.body.classList.remove('dark-mode');
      darkModeToggle.innerHTML = '<i class="fas fa-moon"></i> Dark Mode';
    }
    localStorage.setItem('darkModeEnabled', isEnabled);
  }

  window.toggleDarkMode = function() {
    const isEnabled = !document.body.classList.contains('dark-mode');
    applyDarkMode(isEnabled);
  };

  darkModeToggle.addEventListener('click', window.toggleDarkMode);

  const savedDarkMode = localStorage.getItem('darkModeEnabled');
  if (savedDarkMode === 'true') {
    applyDarkMode(true);
  } else {
    applyDarkMode(false);
  }
  // --- End Dark Mode Logic ---


  // Chart initialization function - called only when needed
  function initChart() {
    if (chartInitialized && progressChart) return;
    try {
      progressChart = new Chart(document.getElementById('progress-chart'), {
        type: 'pie',
        data: {
          labels: ['Completed', 'Lost', 'Pending'],
          datasets: [{
            data: [0, 0, 24],
            backgroundColor: ['#4caf50', '#f44336', '#9e9e9e'],
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: true,
          plugins: {
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                label: (context) => `${context.label}: ${context.raw} hours`
              }
            }
          }
        }
      });
      chartInitialized = true;
      console.log('Chart initialized successfully');
      updateProgressChart();
    } catch (error) {
      console.error('Chart init error:', error);
    }
  }

  // --- Modal Management (REVISED FOR RELIABILITY) ---
  // This is the single entry point for opening/closing ALL modals
  window.toggleModal = function(modalElement, show) {
    if (!modalElement) {
      console.error("toggleModal called with null modalElement. Check DOM element IDs.");
      return;
    }

    if (show) {
      // Show the specific modal
      modalElement.style.display = 'block';
      // Always show backdrop and lock body if any modal is being opened
      modalBackdrop.style.display = 'block';
      document.body.classList.add('modal-open');
      console.log(`${modalElement.id} shown.`);

      // Special setup for specific modals when they are shown
      if (modalElement === quickAddTaskModal) {
        quickTaskDescriptionInput.value = ''; // Reset form
        quickTaskHourSelect.value = new Date().getHours();
        quickTaskPrioritySelect.value = 'none';
      } else if (modalElement === myTasksModal) {
        newTaskTemplateInput.value = ''; // Reset form
        renderMyTasksList(); // Refresh task list
      } else if (modalElement === authModal) {
          authError.textContent = ''; // Clear auth errors on display
          authLoading.style.display = 'none';
          emailInput.value = ''; // Clear fields
          passwordInput.value = '';
          emailInput.focus(); // Focus email input
      }

    } else {
      // Hide the specific modal
      modalElement.style.display = 'none';
      console.log(`${modalElement.id} hidden.`);

      // Check if ANY other modal is still visible among ALL defined modals
      const anyModalStillVisible = allModalElements.some(m => m && m.style.display === 'block');

      if (!anyModalStillVisible) {
        // If NO modals are visible, hide backdrop and unlock body
        modalBackdrop.style.display = 'none';
        document.body.classList.remove('modal-open');
        console.log('All modals closed, hiding backdrop and unlocking body.');
      } else {
        console.log('Other modals still visible, keeping backdrop/body-lock.');
      }

      // Clear auth-specific state when authModal is hidden
      if (modalElement === authModal) {
          authError.textContent = '';
          authLoading.style.display = 'none';
      }
    }
  };
  // --- End REVISED Modal Management ---


  function authWithTimeout(authPromise) {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Network timeout - try Wi-Fi or better signal and retry.')), 30000)
    );
    return Promise.race([authPromise, timeoutPromise]);
  }

  window.handleLogin = async () => {
    if (!navigator.onLine) {
      authError.textContent = 'No internet connection. Please connect to the internet and try again.';
      return;
    }
    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();
    if (!email || !password) {
      authError.textContent = 'Please enter your email and password.';
      return;
    }
    authError.textContent = '';
    authLoading.style.display = 'block';
    console.log('Login attempt started with email:', email);
    try {
      await authWithTimeout(signInWithEmailAndPassword(auth, email, password));
      console.log('Login success');
      toggleModal(authModal, false); // Use new toggle function
    } catch (error) {
      console.error('Login error details:', error.code, error.message);
      let userFacingError = 'Login failed. Please check your credentials or network connection.';

      if (error.code === 'auth/network-request-failed') {
        userFacingError = 'Network error: Failed to connect to authentication server. Please check your internet connection (Wi-Fi recommended) and try again.';
      } else if (error.message.includes('Network timeout')) {
        userFacingError = 'Connection timed out. This can happen on unstable mobile networks. Please try again, consider switching to Wi-Fi if on mobile data.';
      } else if (error.code === 'auth/invalid-email') {
        userFacingError = 'Invalid email address format.';
      } else if (error.code === 'auth/user-not-found') {
        userFacingError = 'No user found with this email. Consider signing up.';
      } else if (error.code === 'auth/wrong-password') {
        userFacingError = 'Incorrect password. Please try again.';
      } else {
        userFacingError = error.message;
      }
      authError.textContent = userFacingError;
    } finally {
      authLoading.style.display = 'none';
    }
  };

  window.handleSignup = async () => {
    if (!navigator.onLine) {
      authError.textContent = 'No internet connection. Please connect to the internet and try again.';
      return;
    }
    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();
    if (!email || !password) {
      authError.textContent = 'Please enter your email and password.';
      return;
    }
    if (password.length < 6) {
      authError.textContent = 'Password must be at least 6 characters.';
      return;
    }
    authError.textContent = '';
    authLoading.style.display = 'block';
    console.log('Signup attempt started with email:', email);
    try {
      await authWithTimeout(createUserWithEmailAndPassword(auth, email, password));
      console.log('Signup success');
      toggleModal(authModal, false); // Use new toggle function
    } catch (error) {
      console.error('Signup error details:', error.code, error.message);
      let userFacingError = 'Signup failed. Please check your credentials or network connection.';

      if (error.code === 'auth/network-request-failed') {
        userFacingError = 'Network error: Failed to connect to authentication server. Please check your internet connection (Wi-Fi recommended) and try again.';
      } else if (error.message.includes('Network timeout')) {
        userFacingError = 'Connection timed out. This can happen on unstable mobile networks. Please try again, consider switching to Wi-Fi if on mobile data.';
      } else if (error.code === 'auth/email-already-in-use') {
        userFacingError = 'This email is already registered. Please try logging in or use a different email.';
      } else if (error.code === 'auth/weak-password') {
        userFacingError = 'Password is too weak. It must be at least 6 characters.';
      } else {
        userFacingError = error.message;
      }
      authError.textContent = userFacingError;
    } finally {
      authLoading.style.display = 'none';
    }
  };

  window.handleQuickAddTask = async () => {
    if (!auth.currentUser) return;

    const taskDescription = quickTaskDescriptionInput.value.trim();
    const hour = parseInt(quickTaskHourSelect.value, 10);
    const priority = quickTaskPrioritySelect.value;

    if (!taskDescription) {
      alert('Please enter a task description.');
      return;
    }

    const targetTaskTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="task"]`);
    const targetPrioritySelect = document.querySelector(`select[data-hour="${hour}"][data-type="priority"]`);

    if (targetTaskTextarea) {
        targetTaskTextarea.value = taskDescription;
    }
    if (targetPrioritySelect) {
        targetPrioritySelect.value = priority;
    }

    await saveDayData();
    toggleModal(quickAddTaskModal, false); // Use new toggle function
  };

  window.addQuickTaskTemplate = async () => {
      if (!auth.currentUser) return;
      const taskText = newTaskTemplateInput.value.trim();
      if (!taskText) {
          alert('Please enter a task template.');
          return;
      }
      if (taskText.length > 100) {
          alert('Task template cannot exceed 100 characters.');
          return;
      }

      try {
          const userTasksRef = collection(db, 'users', auth.currentUser.uid, 'userTasks');
          await addDoc(userTasksRef, {
              text: taskText,
              createdAt: new Date()
          });
          newTaskTemplateInput.value = '';
          console.log('Task template added successfully.');
      } catch (error) {
          console.error('Error adding task template:', error);
          alert('Error adding task template: ' + error.message);
      }
  };

  window.deleteQuickTaskTemplate = async (docId) => {
      if (!auth.currentUser || !confirm('Are you sure you want to delete this task template?')) return;
      try {
          const taskDocRef = doc(db, 'users', auth.currentUser.uid, 'userTasks', docId);
          await deleteDoc(taskDocRef);
          console.log('Task template deleted successfully.');
      } catch (error) {
          console.error('Error deleting task template:', error);
          alert('Error deleting task template: ' + error.message);
      }
  };

  function renderMyTasksList() {
      myTasksList.innerHTML = '';
      if (userTasks.length === 0) {
          myTasksList.innerHTML = '<p style="text-align: center; color: #777; padding: 15px;">No tasks added yet.</p>';
          return;
      }

      userTasks.forEach(task => {
          const taskItem = document.createElement('div');
          taskItem.className = 'my-task-item';
          taskItem.innerHTML = `
              <span>${task.text}</span>
              <button class="delete-task-btn" onclick="deleteQuickTaskTemplate('${task.id}')">
                  <i class="fas fa-trash"></i>
              </button>
          `;
          myTasksList.appendChild(taskItem);
      });
  }

  function populateTaskTemplateSelects() {
      document.querySelectorAll('.task-template-select').forEach(select => {
          const currentSelectedValue = select.value;
          select.innerHTML = '<option value="">Select a template (optional)</option>';
          userTasks.forEach(task => {
              const option = document.createElement('option');
              option.value = task.text;
              option.textContent = task.text;
              select.appendChild(option);
          });
          if (currentSelectedValue && Array.from(select.options).some(opt => opt.value === currentSelectedValue)) {
              select.value = currentSelectedValue;
          } else {
              select.value = '';
          }
      });
  }


  onAuthStateChanged(auth, (user) => {
    if (user) {
      userStatus.textContent = `Logged in as ${user.email}`;
      loginBtn.style.display = 'none';
      logoutBtn.style.display = 'inline';
      toggleModal(authModal, false); // Ensure auth modal closes on successful login
      notLoggedInMessage.style.display = 'none';
      enablePlanner(true);
      updateSubscriptions(user.uid);

      if (unsubscribeUserTasks) unsubscribeUserTasks();
      const userTasksRef = collection(db, 'users', user.uid, 'userTasks');
      const q = query(userTasksRef, orderBy('createdAt', 'asc'));
      unsubscribeUserTasks = onSnapshot(q, (snapshot) => {
          userTasks = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          populateTaskTemplateSelects();
          if (myTasksModal.style.display === 'block') {
              renderMyTasksList();
          }
          console.log('User tasks updated:', userTasks.length, 'templates');
      }, (error) => {
          console.error('Error fetching user tasks:', error);
      });

      if (!chartInitialized) {
          initChart();
      }
      console.log('User authenticated:', user.email);
    } else {
      userStatus.textContent = 'Not logged in';
      loginBtn.style.display = 'inline';
      logoutBtn.style.display = 'none';
      toggleModal(authModal, true); // Show auth modal when logged out
      notLoggedInMessage.style.display = 'block';
      enablePlanner(false);
      clearPlanner();
      dayListeners.forEach(unsub => unsub());
      dayListeners.clear();
      periodDataCache.clear();
      userTasks = [];
      if (unsubscribeUserTasks) {
          unsubscribeUserTasks();
          unsubscribeUserTasks = null;
      }
      populateTaskTemplateSelects();
      if (progressChart) {
          progressChart.destroy();
          progressChart = null;
          chartInitialized = false;
      }
      console.log('Unsubscribed from all Firestore listeners on logout');
    }
  });

  // Initial check on load: If not logged in after 1 sec, open auth modal
  setTimeout(() => {
    if (!auth.currentUser) {
      toggleModal(authModal, true);
      console.log('Forced auth modal show after delay for initial load because user is not logged in.');
    }
  }, 1000);

  logoutBtn.addEventListener('click', async () => {
    try {
      await signOut(auth);
      console.log('Logout successful');
    } catch (error) {
      console.error('Logout error:', error);
      alert('Error logging out: ' + error.message);
    }
  });

  const hours = Array.from({ length: 24 }, (_, i) => i);
  let selectedDate = new Date();
  let dayListeners = new Map();
  let periodDataCache = new Map();
  let currentPeriod = 'daily';

  datePicker.valueAsDate = selectedDate;
  updateDateDisplay();
  generatePlannerTable();
  populateQuickTaskHours();

  datePicker.addEventListener('change', () => {
    selectedDate = datePicker.valueAsDate;
    updateDateDisplay();
    if (auth.currentUser) {
      updateSubscriptions(auth.currentUser.uid);
      applyDataToTableFromCache();
    }
  });

  periodSelector.addEventListener('change', () => {
    currentPeriod = periodSelector.value;
    if (auth.currentUser) {
      updateSubscriptions(auth.currentUser.uid);
      updateProgressChart();
    }
    updateTitles();
  });

  resetDayBtn.addEventListener('click', () => {
    if (auth.currentUser && confirm('Reset this day? All data will be cleared.')) {
      resetDay();
    }
  });

  function updateDateDisplay() {
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    dateDisplay.textContent = selectedDate.toLocaleDateString('en-US', options);
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function updateTitles() {
    progressTitle.innerHTML = `<i class="fas fa-chart-pie"></i> ${capitalize(currentPeriod)} Progress`;
  }
  updateTitles();

  function populateQuickTaskHours() {
    quickTaskHourSelect.innerHTML = '';
    hours.forEach(hour => {
      const option = document.createElement('option');
      option.value = hour;
      option.textContent = formatHour(hour);
      quickTaskHourSelect.appendChild(option);
    });
    quickTaskHourSelect.value = new Date().getHours();
  }

  function generatePlannerTable() {
    while (plannerBody.firstChild) {
        plannerBody.removeChild(plannerBody.firstChild);
    }
    const fragment = document.createDocumentFragment();

    hours.forEach(hour => {
      const tr = document.createElement('tr');

      const tdTime = document.createElement('td');
      tdTime.className = 'time-column';
      tdTime.textContent = formatHour(hour);
      tr.appendChild(tdTime);

      const tdTask = document.createElement('td');
      tdTask.className = 'task-column';

      const taskTemplateSelect = document.createElement('select');
      taskTemplateSelect.className = 'task-template-select';
      taskTemplateSelect.dataset.hour = hour;
      taskTemplateSelect.innerHTML = '<option value="">Select a template (optional)</option>';
      taskTemplateSelect.addEventListener('change', (event) => {
          const selectedValue = event.target.value;
          const taskTextarea = event.target.nextElementSibling;
          if (selectedValue) {
              taskTextarea.value = selectedValue;
          } else {
              taskTextarea.value = '';
          }
          saveDayData();
      });
      tdTask.appendChild(taskTemplateSelect);

      const taskTextarea = document.createElement('textarea');
      taskTextarea.placeholder = 'Enter task to be done...';
      taskTextarea.dataset.hour = hour;
      taskTextarea.dataset.type = 'task';
      taskTextarea.className = 'task-textarea';
      taskTextarea.addEventListener('change', saveDayData);
      taskTextarea.addEventListener('keydown', handleBulletPoint);
      tdTask.appendChild(taskTextarea);
      tr.appendChild(tdTask);

      const tdPriority = document.createElement('td');
      tdPriority.className = 'priority-column';
      const prioritySelect = document.createElement('select');
      prioritySelect.className = 'priority-select';
      prioritySelect.dataset.hour = hour;
      prioritySelect.dataset.type = 'priority';
      prioritySelect.innerHTML = `
        <option value="none">None</option>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      `;
      prioritySelect.addEventListener('change', () => {
          saveDayData();
          updatePriorityVisual(taskTextarea, prioritySelect.value);
      });
      tdPriority.appendChild(prioritySelect);
      tr.appendChild(tdPriority);

      const tdDone = document.createElement('td');
      tdDone.className = 'done-column';
      const doneTextarea = document.createElement('textarea');
      doneTextarea.placeholder = 'What was accomplished...';
      doneTextarea.dataset.hour = hour;
      doneTextarea.dataset.type = 'done';
      doneTextarea.className = 'done-textarea';
      doneTextarea.addEventListener('change', saveDayData);
      doneTextarea.addEventListener('keydown', handleBulletPoint);
      tdDone.appendChild(doneTextarea);
      tr.appendChild(tdDone);

      const tdStatus = document.createElement('td');
      tdStatus.className = 'status-column';
      const statusButtons = document.createElement('div');
      statusButtons.className = 'status-buttons';

      const completedBtn = document.createElement('div');
      completedBtn.className = 'status-btn completed-btn';
      completedBtn.innerHTML = '<i class="fas fa-check"></i>';
      completedBtn.dataset.hour = hour;
      completedBtn.addEventListener('click', () => setStatus(hour, 'completed'));

      const lostBtn = document.createElement('div');
      lostBtn.className = 'status-btn lost-btn';
      lostBtn.innerHTML = '<i class="fas fa-times"></i>';
      lostBtn.dataset.hour = hour;
      lostBtn.addEventListener('click', () => setStatus(hour, 'lost'));

      statusButtons.appendChild(completedBtn);
      statusButtons.appendChild(lostBtn);
      tdStatus.appendChild(statusButtons);
      tr.appendChild(tdStatus);

      fragment.appendChild(tr);
    });
    plannerBody.appendChild(fragment);
    if (auth.currentUser) {
        populateTaskTemplateSelects();
    }
  }

  // --- New: Bullet Point Handler for Textareas ---
  function handleBulletPoint(event) {
    if (event.key === 'Enter') {
        event.preventDefault();

        const textarea = event.target;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const value = textarea.value;

        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const currentLine = value.substring(lineStart, start);

        if (currentLine.trim() === '-' || currentLine.trim() === '*') {
            textarea.value = value.substring(0, lineStart) + value.substring(end);
            textarea.selectionStart = textarea.selectionEnd = lineStart;
        } else {
            const newValue = value.substring(0, start) + '\n- ' + value.substring(end);
            textarea.value = newValue;
            textarea.selectionStart = textarea.selectionEnd = start + 3;
        }
        saveDayData();
    } else if (event.key === 'Backspace') {
        const textarea = event.target;
        const start = textarea.selectionStart;
        const end = textarea.value.length;
        const value = textarea.value;

        if (start !== end) return;

        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const currentLine = value.substring(lineStart, start);

        if ((currentLine.endsWith('- ') || currentLine.endsWith('* ')) && (currentLine.trim().length === 1)) {
            const bulletPoint = currentLine.trim();
            const bulletLength = bulletPoint.length + 1; // "- " is 2 chars, "\n" is 1 = 3
            if (value.substring(start - bulletLength, start) === `\n${bulletPoint} `) {
                event.preventDefault();
                const newValue = value.substring(0, start - bulletLength) + value.substring(start);
                textarea.value = newValue;
                textarea.selectionStart = textarea.selectionEnd = start - bulletLength;
                saveDayData();
            }
        }
    }
  }
  // --- End Bullet Point Handler ---


  function formatHour(hour) {
    if (hour === 0) return '12 AM';
    if (hour < 12) return `${hour} AM`;
    if (hour === 12) return '12 PM';
    return `${hour - 12} PM`;
  }

  function setStatus(hour, status) {
    if (!auth.currentUser) return;
    const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
    const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);

    completedBtn.classList.remove('active');
    lostBtn.classList.remove('active');
    if (status === 'completed') completedBtn.classList.add('active');
    else if (status === 'lost') lostBtn.classList.add('active');

    saveDayData();
  }

  function updatePriorityVisual(taskTextarea, priority) {
      taskTextarea.classList.remove('priority-none', 'priority-low', 'priority-medium', 'priority-high');
      if (priority && priority !== 'none') {
          taskTextarea.classList.add(`priority-${priority}`);
      }
  }

  async function saveDayData() {
    if (!auth.currentUser) return;

    const dayData = { hours: {} };
    hours.forEach(hour => {
      const taskTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="task"]`);
      const doneTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="done"]`);
      const prioritySelect = document.querySelector(`select[data-hour="${hour}"][data-type="priority"]`);
      const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
      const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);

      dayData.hours[hour] = {
        task: taskTextarea.value,
        done: doneTextarea.value,
        priority: prioritySelect ? prioritySelect.value : 'none',
        status: completedBtn.classList.contains('active') ? 'completed' :
                (lostBtn.classList.contains('active') ? 'lost' : 'pending')
      };
    });

    try {
      const dateKey = selectedDate.toISOString().split('T')[0];
      await setDoc(doc(db, 'users', auth.currentUser.uid, 'days', dateKey), dayData);
      console.log('Saved to cloud');
    } catch (error) {
      console.error('Save error:', error);
      alert('Error saving data: ' + error.message);
    }
    updateProgressChart();
  }

  function subscribeToDay(uid, dateKey, selectedKey) {
    if (dayListeners.has(dateKey)) return;

    const dayDocRef = doc(db, 'users', uid, 'days', dateKey);
    const unsubscribe = onSnapshot(dayDocRef, (docSnapshot) => {
      const dayData = docSnapshot.exists() ? docSnapshot.data() : { hours: {} };
      periodDataCache.set(dateKey, dayData);
      if (dateKey === selectedKey) {
        applyDataToTable(dayData);
      }
      if (chartInitialized) {
          updateProgressChart();
      }
      console.log(`Loaded/Updated from cloud for ${dateKey}`);
    }, (error) => {
      console.error(`Load error for ${dateKey}:`, error);
    });
    dayListeners.set(dateKey, unsubscribe);
  }

  function updateSubscriptions(uid) {
    const selectedKey = selectedDate.toISOString().split('T')[0];
    let requiredDates = [];

    if (currentPeriod === 'daily') {
      requiredDates = [selectedKey];
    } else if (currentPeriod === 'weekly') {
      for (let i = 0; i < 7; i++) {
        let d = new Date(selectedDate);
        d.setDate(d.getDate() - i);
        requiredDates.push(d.toISOString().split('T')[0]);
      }
    } else if (currentPeriod === 'monthly') {
      for (let i = 0; i < 30; i++) {
        let d = new Date(selectedDate);
        d.setDate(d.getDate() - i);
        requiredDates.push(d.toISOString().split('T')[0]);
      }
    }

    for (let [key, unsub] of dayListeners.entries()) {
      if (!requiredDates.includes(key)) {
        unsub();
        dayListeners.delete(key);
        periodDataCache.delete(key);
      }
    }

    requiredDates.forEach(key => subscribeToDay(uid, key, selectedKey));
  }

  function applyDataToTableFromCache() {
    const selectedKey = selectedDate.toISOString().split('T')[0];
    const dayData = periodDataCache.get(selectedKey) || { hours: {} };
    applyDataToTable(dayData);
  }

  function applyDataToTable(dayData) {
    hours.forEach(hour => {
      const hourData = dayData.hours?.[hour] || {};
      const taskTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="task"]`);
      const taskTemplateSelect = document.querySelector(`select.task-template-select[data-hour="${hour}"]`);
      const doneTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="done"]`);
      const prioritySelect = document.querySelector(`select[data-hour="${hour}"][data-type="priority"]`);
      const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
      const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);

      if (taskTextarea) {
        taskTextarea.value = hourData.task || '';
        updatePriorityVisual(taskTextarea, hourData.priority || 'none');
      }
      if (taskTemplateSelect) {
        if (userTasks.some(t => t.text === hourData.task)) {
            taskTemplateSelect.value = hourData.task;
        } else {
            taskTemplateSelect.value = '';
        }
      }

      if (doneTextarea) doneTextarea.value = hourData.done || '';
      if (prioritySelect) prioritySelect.value = hourData.priority || 'none';

      completedBtn?.classList.remove('active');
      lostBtn?.classList.remove('active');
      if (hourData.status === 'completed') completedBtn?.classList.add('active');
      else if (hourData.status === 'lost') lostBtn?.classList.add('active');
    });
  }

  function updateProgressChart() {
    if (!progressChart) {
      console.warn('Chart not initialized yet - skipping update');
      return;
    }

    let completed = 0;
    let lost = 0;
    let pending = 0;
    let totalHours = 0;

    if (currentPeriod === 'daily') {
      hours.forEach(hour => {
        const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
        const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);
        if (completedBtn?.classList.contains('active')) completed++;
        else if (lostBtn?.classList.contains('active')) lost++;
      });
      pending = 24 - completed - lost;
      totalHours = 24;
    } else {
      for (let dayData of periodDataCache.values()) {
        let dayCompleted = 0;
        let dayLost = 0;
        for (let h = 0; h < 24; h++) {
          const status = dayData.hours?.[h]?.status || 'pending';
          if (status === 'completed') dayCompleted++;
          else if (status === 'lost') dayLost++;
        }
        completed += dayCompleted;
        lost += dayLost;
        totalHours += 24;
      }
      pending = totalHours - completed - lost;
    }

    progressChart.data.datasets[0].data = [completed, lost, pending];
    progressChart.update();

    const totalTracked = completed + lost;
    const percent = totalTracked > 0 ? Math.round((completed / totalTracked) * 100) : 0;
    progressText.textContent = `Progress: ${percent}% completed (of tracked hours)`;

    if (totalTracked > 0 && percent >= 70) {
      periodStatus.textContent = `${capitalize(currentPeriod)} Status: Success!`;
      periodStatus.className = 'day-status status-done';
    } else if (totalTracked > 0) {
      periodStatus.textContent = `${capitalize(currentPeriod)} Status: Needs Improvement`;
      periodStatus.className = 'day-status status-lost';
    } else {
      periodStatus.textContent = `${capitalize(currentPeriod)} Status: Not enough data`;
      periodStatus.className = 'day-status status-lost';
    }
  }

  async function resetDay() {
    if (!auth.currentUser) return;

    hours.forEach(hour => {
      const taskTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="task"]`);
      const taskTemplateSelect = document.querySelector(`select.task-template-select[data-hour="${hour}"]`);
      const doneTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="done"]`);
      const prioritySelect = document.querySelector(`select[data-hour="${hour}"][data-type="priority"]`);
      const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
      const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);

      if (taskTextarea) {
        taskTextarea.value = '';
        updatePriorityVisual(taskTextarea, 'none');
      }
      if (taskTemplateSelect) taskTemplateSelect.value = '';
      if (doneTextarea) doneTextarea.value = '';
      if (prioritySelect) prioritySelect.value = 'none';
      completedBtn?.classList.remove('active');
      lostBtn?.classList.remove('active');
    });

    try {
      const dateKey = selectedDate.toISOString().split('T')[0];
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'days', dateKey));
      periodDataCache.delete(dateKey);
      console.log('Day reset in cloud and cache');
    } catch (error) {
      console.error('Reset error:', error);
      alert('Error resetting day: ' + error.message);
    }
    updateProgressChart();
  }

  function enablePlanner(enabled) {
    const textareas = document.querySelectorAll('textarea');
    const buttons = document.querySelectorAll('.status-btn');
    const selects = document.querySelectorAll('select.priority-select');
    const taskTemplateSelects = document.querySelectorAll('select.task-template-select');

    datePicker.disabled = !enabled;
    resetDayBtn.disabled = !enabled;
    periodSelector.disabled = !enabled;
    quickAddTaskBtn.disabled = !enabled;
    manageTasksBtn.disabled = !enabled;

    textareas.forEach(ta => { ta.disabled = !enabled; });
    buttons.forEach(btn => { btn.style.pointerEvents = enabled ? 'auto' : 'none'; btn.style.opacity = enabled ? 1 : 0.5; });
    selects.forEach(sel => { sel.disabled = !enabled; });
    taskTemplateSelects.forEach(sel => { sel.disabled = !enabled; });
  }

  function clearPlanner() {
    hours.forEach(hour => {
      const taskTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="task"]`);
      const taskTemplateSelect = document.querySelector(`select.task-template-select[data-hour="${hour}"]`);
      const doneTextarea = document.querySelector(`textarea[data-hour="${hour}"][data-type="done"]`);
      const prioritySelect = document.querySelector(`select[data-hour="${hour}"][data-type="priority"]`);
      const completedBtn = document.querySelector(`.completed-btn[data-hour="${hour}"]`);
      const lostBtn = document.querySelector(`.lost-btn[data-hour="${hour}"]`);

      if (taskTextarea) {
        taskTextarea.value = '';
        updatePriorityVisual(taskTextarea, 'none');
      }
      if (taskTemplateSelect) taskTemplateSelect.value = '';
      if (doneTextarea) doneTextarea.value = '';
      if (prioritySelect) prioritySelect.value = 'none';
      completedBtn?.classList.remove('active');
      lostBtn?.classList.remove('active');
    });
    updateProgressChart();
  }

  console.log('Network status:', navigator.onLine ? 'Online' : 'Offline');
  window.addEventListener('online', () => console.log('Network online'));
  window.addEventListener('offline', () => console.log('Network offline'));
});