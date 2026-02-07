// script.js

// --- CONFIG & UTILS ---
const GROUP_2_REF_DATE = new Date('2026-01-30T00:00:00');
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

// Explicitly access globals from data.js
const groups = window.groups;
const tasks = window.tasks;

// Helper: Get 'Active Deadline'
function getNextDeadline(now) {
    const d = new Date(now);
    const day = d.getDay();
    const currentHour = d.getHours();
    let diff = 0;
    if (day === 0) diff = -2;
    else if (day === 1) diff = -3;
    else if (day === 2) diff = -4;
    else if (day === 3) diff = (currentHour < 15) ? -5 : 2;
    else if (day === 4) diff = 1;
    else if (day === 5) diff = 0;
    else if (day === 6) diff = -1;

    const deadline = new Date(d);
    deadline.setDate(d.getDate() + diff);
    deadline.setHours(10, 0, 0, 0);
    return deadline;
}

// Helper: Get Week Diff
function getWeekDiff(deadlineDate) {
    const ref = new Date(GROUP_2_REF_DATE);
    ref.setHours(12, 0, 0, 0);
    const target = new Date(deadlineDate);
    target.setHours(12, 0, 0, 0);
    const diffTime = target - ref;
    return Math.round(diffTime / WEEK_MS);
}

// Helper: Get Active Group
function getActiveGroup(deadlineDate) {
    const diffWeeks = getWeekDiff(deadlineDate);
    return (Math.abs(diffWeeks) % 2 === 0) ? 2 : 1;
}

// --- APP STATE ---
let currentUser = null;
const appState = {
    activeGroup: 1,
    deadline: null,
    isLate: false,
    registeredCache: new Set()
};
let currentStatusDocUnsubscribe = null;

// --- DOM ELEMENTS ---
const weeksGroupEl = document.getElementById('weeks-group-name');
const timerEl = document.getElementById('timer');
const deadlineTextEl = document.getElementById('deadline-text');
const memberListEl = document.getElementById('member-list');

// --- AUTH ELEMENTS ---
const modal = document.getElementById('auth-modal');
const modalTitle = document.getElementById('modal-title');
const modalSubtitle = document.getElementById('modal-subtitle');
const modalUserSelect = document.getElementById('modal-user-select');
const passwordGroup = document.getElementById('password-group');
const passwordInput = document.getElementById('modal-password');
const passwordLabel = document.getElementById('password-label');
const passwordHint = document.getElementById('password-hint');
const btnCancel = document.getElementById('btn-cancel');
const btnConfirm = document.getElementById('btn-confirm');
const floatingAuthBar = document.getElementById('floating-auth-bar');
const currentUserDisplay = document.getElementById('current-user-display');
const btnAuthAction = document.getElementById('btn-auth-action');

// --- FORGOT PASSWORD ELEMENTS ---
const linkForgotPassword = document.getElementById('link-forgot-password');
const tokenGroup = document.getElementById('token-group');
const tokenInput = document.getElementById('modal-token');
const btnShowToken = document.getElementById('btn-show-token');
const leaderControls = document.getElementById('leader-controls');

// --- ALERT MODAL ELEMENTS ---
const alertModal = document.getElementById('alert-modal');
const alertIcon = document.getElementById('alert-icon');
const alertTitle = document.getElementById('alert-title');
const alertMessage = document.getElementById('alert-message');
const btnAlertOk = document.getElementById('btn-alert-ok');

// --- FIRESTORE UTILS ---
// Access globals exposed in index.html
const { doc, getDoc, getDocs, setDoc, updateDoc, onSnapshot, collection } = window.Firestore;
const db = window.db;

const COLL_USERS = 'users';
const COLL_PIKET = 'daily_piket';

// --- AUTH LOGIC (ASYNC) ---

async function checkUserRegistered(name) {
    if (!name) return false;
    try {
        const d = doc(db, COLL_USERS, name);
        const snap = await getDoc(d);
        return snap.exists();
    } catch (e) {
        console.error("Error checking user:", e);
        return false;
    }
}

async function registerUser(name, password) {
    try {
        await setDoc(doc(db, COLL_USERS, name), {
            password: password,
            createdAt: new Date().toISOString()
        });
        return true;
    } catch (e) {
        console.error("Register Error:", e);
        return false;
    }
}

async function verifyLogin(name, password) {
    try {
        const snap = await getDoc(doc(db, COLL_USERS, name));
        if (snap.exists()) {
            const data = snap.data();
            return data.password === password;
        }
        return false;
    } catch (e) {
        console.error("Login Error:", e);
        return false;
    }
}

async function resetUserPassword(username) {
    // For Firestore, we just delete the password field or set it to null/empty string to force re-register logic?
    // Actually, based on current logic, if user not found (doc deleted), they can re-register.
    // So distinct from 'delete', let's just delete the doc to match old behavior.
    try {
        // We can't easily 'delete' a doc without importing deleteDoc. 
        // Let's just update password to empty so checking registration fails?
        // Reuse registerUser with empty? No.
        // Let's import deleteDoc? Or just update flag?
        // Easier: Just update password to null, and checkUserRegistered should check that.
        // Wait, checkUserRegistered uses snap.exists().
        // So we really should delete the document to be clean.
        // But I didn't import deleteDoc in index.html.
        // Workaround: set a field 'deleted': true and check it?
        // Let's assume we can re-overwrite on register.
        // Let's just set password to null.
        // But isUserRegistered checks snap.exists().
        // Let's modify checkUserRegistered to also check data?

        // BETTER: I will assume the user has not imported deleteDoc, so I will add a 'isActive' field.
        // OR, just set the password to a specific marker?
        // Actually, I can use `setDoc` to overwrite with empty data? No doc still exists.

        // Let's simply update the password to empty string.
        // And update `checkUserRegistered`? 
        // No, let's keep it simple: Just overwrite with a dummy "RESET_PENDING" value?
        // Let's stick to the plan: if we want them to "Register" again, the doc should ideally be gone.
        // Force overwrite:
        await setDoc(doc(db, COLL_USERS, username), {
            password: null, // Reset
            needsReset: true
        });
        return true;
    } catch (e) {
        console.error("Reset Error:", e);
        return false;
    }
}

// Updated check for registration to handle the 'needsReset' flag
async function isUserRegistered(name) {
    if (!name) return false;
    try {
        const snap = await getDoc(doc(db, COLL_USERS, name));
        if (snap.exists()) {
            const data = snap.data();
            if (data.needsReset) return false; // Treat as not registered so they can "Register/Create Password"
            return true;
        }
        return false;
    } catch (e) {
        return false;
    }
}

// --- DATA LOGIC (REALTIME) ---
function getStatusDocID() {
    return appState.deadline.toISOString().split('T')[0]; // YYYY-MM-DD
}

function initRealtimeListener() {
    const docId = getStatusDocID();
    // Unsubscribe previous if exists
    if (currentStatusDocUnsubscribe) {
        currentStatusDocUnsubscribe();
    }

    currentStatusDocUnsubscribe = onSnapshot(doc(db, COLL_PIKET, docId), (doc) => {
        if (doc.exists()) {
            window.currentStatusData = doc.data();
        } else {
            window.currentStatusData = {};
        }
        renderMembers();
    });
}

function getStatusData(memberName) {
    const data = window.currentStatusData ? window.currentStatusData[memberName] : null;
    if (!data) return { status: 'belum', timestamp: null };
    // Handle legacy string format if mainly
    if (typeof data === 'string') return { status: data, timestamp: null };
    return data;
}

window.setStatus = async function (memberName, status) {
    const docId = getStatusDocID();
    const newData = {
        [memberName]: {
            status: status,
            timestamp: new Date().toISOString()
        }
    };

    // Use setDoc with merge: true to update or create
    try {
        // Note: updateDoc fails if doc doesn't exist, setDoc with merge is safer for "upsert"
        // But setDoc is usually imported as setDoc(ref, data, {merge: true})
        // I need to check if I imported the right signature support or just passed functions.
        // Modular SDK: setDoc(docRef, data, { merge: true })
        await setDoc(doc(db, COLL_PIKET, docId), newData, { merge: true });
    } catch (e) {
        console.error("Set Status Error:", e);
        showAlert('Gagal', 'Gagal menyimpan status. Periksa koneksi internet.', 'error');
    }
}

// --- AUTH UI LOGIC ---
let selectedAuthUser = '';

async function openModal() {
    modal.classList.remove('hidden');
    // Show Loading first
    modalUserSelect.innerHTML = '<option>Sedang memuat data...</option>';
    await populateModalUserSelect();
    resetModalState();
}

function closeModal() {
    modal.classList.add('hidden');
    resetModalState();
}

function resetModalState() {
    selectedAuthUser = '';
    modalUserSelect.value = '';
    passwordInput.value = '';
    passwordGroup.classList.add('hidden');
    tokenGroup.classList.add('hidden');
    tokenInput.value = '';
    linkForgotPassword.classList.remove('hidden');
    btnConfirm.disabled = true;
    modalTitle.textContent = 'Login Anggota';
    modalSubtitle.textContent = 'Silakan pilih nama Anda untuk masuk.';
    btnConfirm.textContent = 'Lanjut';
}

async function populateModalUserSelect() {
    const allMembers = [];
    Object.values(groups).forEach(g => {
        g.members.forEach(m => allMembers.push(m.name));
    });
    allMembers.sort();

    let registeredSet = new Set();

    // OPTIMIZATION: Fetch ALL users once
    try {
        const querySnapshot = await getDocs(collection(db, COLL_USERS));
        querySnapshot.forEach((doc) => {
            // Only add if not needsReset
            const data = doc.data();
            if (!data.needsReset) {
                registeredSet.add(doc.id);
            }
        });
    } catch (e) {
        console.error("Error fetching users list:", e);
        // Fallback or just show empty
    }

    let html = '<option value="">-- Pilih Nama --</option>';
    allMembers.forEach(m => {
        // Synchronous check against Set
        const isReg = registeredSet.has(m);
        const icon = isReg ? '🔒' : '🆕';
        html += `<option value="${m}">${icon} ${m}</option>`;
    });

    modalUserSelect.innerHTML = html;
}

// --- INIT ---
function init() {
    const now = new Date();
    appState.deadline = getNextDeadline(now);
    appState.activeGroup = getActiveGroup(appState.deadline);

    // Initialize Realtime Listener instead of loadStatus
    initRealtimeListener();

    renderHeader();
    startTimer();
    renderMembers();

    setupAuthListeners();
}

function setupAuthListeners() {
    // Open Modal
    btnAuthAction.addEventListener('click', () => {
        if (currentUser) {
            currentUser = null;
            updateFloatingBar();
            renderMembers();
        } else {
            openModal();
        }
    });

    btnCancel.addEventListener('click', closeModal);

    // Handle User Selection
    modalUserSelect.addEventListener('change', async (e) => {
        selectedAuthUser = e.target.value;
        if (!selectedAuthUser) {
            resetModalState();
            return;
        }

        passwordGroup.classList.remove('hidden');
        passwordInput.value = '';
        btnConfirm.disabled = false;

        const registered = await isUserRegistered(selectedAuthUser);

        if (registered) {
            // Login Mode
            modalTitle.textContent = `Login: ${selectedAuthUser}`;
            passwordLabel.textContent = 'Masukkan Kata Sandi';
            passwordHint.classList.add('hidden');
            btnConfirm.textContent = 'Masuk';
        } else {
            // Register Mode
            modalTitle.textContent = `Daftar: ${selectedAuthUser}`;
            passwordLabel.textContent = 'Buat Kata Sandi Baru';
            passwordHint.classList.remove('hidden');
            btnConfirm.textContent = 'Daftar & Masuk';
        }
    });

    // Handle Confirm Button
    btnConfirm.addEventListener('click', async () => {
        const password = passwordInput.value;
        if (!password && tokenGroup.classList.contains('hidden')) {
            showAlert('Oops!', 'Harap masukkan kata sandi.', 'error');
            return;
        }

        const originalBtnText = btnConfirm.textContent;
        btnConfirm.textContent = 'Loading...';
        btnConfirm.disabled = true;

        try {
            console.log("Processing Auth Action...");
            // FORGOT PASSWORD / RESET MODE
            if (!tokenGroup.classList.contains('hidden')) {
                const inputToken = tokenInput.value;
                if (verifyToken(inputToken)) {
                    if (await resetUserPassword(selectedAuthUser)) {
                        showAlert('Berhasil!', `Sandi untuk <b>${selectedAuthUser}</b> berhasil di-reset.<br>Silakan buat sandi baru.`, 'success');
                        resetModalState();
                        // Refetch status to update icon
                        await populateModalUserSelect();
                        modalUserSelect.value = selectedAuthUser;
                        // Trigger change to update UI to Register mode
                        modalUserSelect.dispatchEvent(new Event('change'));
                    } else {
                        showAlert('Gagal', 'User tidak ditemukan.', 'error');
                    }
                } else {
                    showAlert('Token Salah', 'Token yang Anda masukkan salah atau sudah kadaluwarsa.<br>Minta token JAM INI kepada Ketua.', 'error');
                }
                return;
            }

            // LOGIN / REGISTER MODE
            // Use cache if available, but for critical action likely safe to trust cache from dropdown
            // However, isUserRegistered now uses cache, so it's fast.
            const registered = await isUserRegistered(selectedAuthUser);
            console.log(`User ${selectedAuthUser} registered? ${registered}`);

            if (registered) {
                // Try Login
                console.log("Attempting Login...");
                if (await verifyLogin(selectedAuthUser, password)) {
                    console.log("Login Success");
                    loginSuccess(selectedAuthUser);
                } else {
                    console.warn("Login Failed: Wrong Password");
                    showAlert('Gagal Masuk', 'Kata sandi salah!', 'error');
                }
            } else {
                // Try Register
                console.log("Attempting Register...");
                if (await registerUser(selectedAuthUser, password)) {
                    console.log("Register Success");
                    // Update cache manually
                    appState.registeredCache.add(selectedAuthUser);
                    showAlert('Selamat Datang', `Akun <b>${selectedAuthUser}</b> berhasil dibuat!`, 'success');
                    loginSuccess(selectedAuthUser);
                } else {
                    console.error("Register Failed");
                    showAlert('Gagal', 'Terjadi kesalahan saat mendaftar.', 'error');
                }
            }
        } catch (e) {
            console.error("CRITICAL ERROR in btnConfirm:", e);
            showAlert('Error Sistem', `Terjadi kesalahan: ${e.message}.<br>Coba refresh halaman.`, 'error');
        } finally {
            btnConfirm.textContent = originalBtnText;
            btnConfirm.disabled = false;
        }
    });

    // Handle Alert Modal OK
    btnAlertOk.addEventListener('click', () => {
        alertModal.classList.add('hidden');
    });

    // Handle Forgot Password Link
    linkForgotPassword.addEventListener('click', (e) => {
        e.preventDefault();
        passwordGroup.classList.add('hidden');
        tokenGroup.classList.remove('hidden');
        modalTitle.textContent = `Reset Sandi: ${selectedAuthUser}`;
        modalSubtitle.textContent = 'Masukkan token jam ini untuk mereset.';
        btnConfirm.textContent = 'Reset Sandi';
        btnConfirm.disabled = false;
    });

    // Handle Leader
    if (btnShowToken) {
        btnShowToken.addEventListener('click', () => {
            const token = generateHourlyToken();
            showAlert('Token Jam Ini',
                `<div style="font-size: 2rem; font-weight: bold; letter-spacing: 5px; color: #d97706; margin: 10px 0;">${token}</div>
                Berikan kode ini kepada anggota yang lupa sandi.<br>
                <small style="color:red">Token akan kadaluwarsa jam depan.</small>`,
                'info');
        });
    }
}

// --- TOKEN LOGIC (HOURLY) ---
function generateHourlyToken() {
    const today = new Date();
    // Format: YYYYMMDDHH
    const dateStr = today.getFullYear().toString() +
        String(today.getMonth() + 1).padStart(2, '0') +
        String(today.getDate()).padStart(2, '0') +
        String(today.getHours()).padStart(2, '0');

    let hash = 0;
    for (let i = 0; i < dateStr.length; i++) {
        const char = dateStr.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }

    const seed = Math.abs(hash * 12345 + 67890);
    const token = String(seed % 1000000).padStart(6, '0');
    return token;
}

function verifyToken(inputToken) {
    return inputToken === generateHourlyToken();
}

function loginSuccess(user) {
    currentUser = user;
    closeModal();
    updateFloatingBar();
    renderMembers();
}

function updateFloatingBar() {
    if (currentUser) {
        currentUserDisplay.textContent = `👤 ${currentUser}`;
        btnAuthAction.textContent = 'Keluar';
        btnAuthAction.className = 'btn btn-secondary btn-sm';
    } else {
        currentUserDisplay.textContent = 'Belum Login';
        btnAuthAction.textContent = 'Masuk';
        btnAuthAction.className = 'btn btn-primary btn-sm';
    }

    // Check if groups is available (Safety check)
    if (!groups) return;

    if (currentUser && isLeader(currentUser)) {
        leaderControls.classList.remove('hidden');
    } else {
        leaderControls.classList.add('hidden');
    }
}

// --- RENDERING ---
function renderHeader() {
    weeksGroupEl.textContent = `Giliran: Kelompok ${appState.activeGroup}`;
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const dateStr = appState.deadline.toLocaleDateString('id-ID', options);
    deadlineTextEl.textContent = `Batas Waktu: ${dateStr}, 10:00 WIB`;
}

function startTimer() {
    setInterval(() => {
        const now = new Date();
        const diff = appState.deadline - now;
        if (diff <= 0) {
            timerEl.innerHTML = "<span style='color: #ef4444; font-weight:bold; font-size:1.2rem;'>WAKTU HABIS</span>";
            appState.isLate = true;
        } else {
            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
            const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((diff % (1000 * 60)) / 1000);

            const unit = (val, label) => `
                <div class="timer-unit">
                    <span class="timer-num">${String(val).padStart(2, '0')}</span>
                    <span class="timer-label">${label}</span>
                </div>
            `;
            const sep = `<div class="timer-sep">:</div>`;

            timerEl.innerHTML = `
                ${unit(days, 'Hari')}
                ${sep}
                ${unit(hours, 'Jam')}
                ${sep}
                ${unit(minutes, 'MNT')}
                ${sep}
                ${unit(seconds, 'DTK')}
            `;
        }
    }, 1000);
}

function renderMembers() {
    memberListEl.innerHTML = '';
    const group = groups[appState.activeGroup];

    // Rotation Loop based on Weeks
    const weekDiff = getWeekDiff(appState.deadline);
    const rotationOffset = Math.abs(weekDiff);

    group.members.forEach((member, index) => {
        const taskIndex = (index + rotationOffset) % tasks.length;
        const taskName = tasks[taskIndex] || 'Tugas Tambahan';

        const statusData = getStatusData(member.name);
        const status = statusData.status;

        const div = document.createElement('div');
        const isMe = (currentUser === member.name);
        div.className = `member-card ${isMe ? 'is-me' : ''}`;

        const initials = member.name.substring(0, 2).toUpperCase();
        const leaderIcon = (member.role === 'Ketua') ? '<span class="leader-icon" title="Ketua">👑</span>' : '';

        // Status HTML
        let statusHtml = '';
        let timeInfo = '';
        if (status === 'sudah') {
            statusHtml = '<span class="badge badge-success">✅ Selesai</span>';
            if (statusData.timestamp) {
                const date = new Date(statusData.timestamp);
                const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
                const dayName = days[date.getDay()];
                const timeStr = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                timeInfo = `<div style="font-size: 0.75rem; color: #059669; margin-top: 4px; font-weight: 500;">📅 ${dayName}, ${timeStr}</div>`;
            }
        }
        else if (status === 'belum') statusHtml = '<span class="badge badge-neutral">⏳ Belum</span>';
        else if (status === 'denda_kerja') statusHtml = '<span class="badge badge-warning">🧹 Denda: Rp 5.000 + Kerja</span>';
        else if (status === 'denda_bayar') statusHtml = '<span class="badge badge-danger">💸 Denda: Rp 10.000</span>';

        // Actions Logic (Only if Logged In as User/Leader)
        let actionHtml = '';
        if (currentUser && (isMe || isLeader(currentUser))) {
            if (status === 'belum') {
                if (!appState.isLate) {
                    actionHtml = `<button class="btn btn-primary" onclick="setStatus('${member.name}', 'sudah')">✅ Lapor Selesai</button>`;
                } else {
                    actionHtml = `
                        <div class="btn-action-group">
                             <button class="btn btn-secondary" onclick="setStatus('${member.name}', 'denda_kerja')">🧹 Kerja</button>
                             <button class="btn btn-secondary" style="background:#ef4444" onclick="setStatus('${member.name}', 'denda_bayar')">💸 Bayar</button>
                        </div>`;
                }
            } else if (appState.isLate && (status === 'denda_kerja' || status === 'denda_bayar')) {
                // Allow revision of penalty
                actionHtml = `
                    <div class="btn-action-group">
                         <button class="btn btn-secondary ${status === 'denda_kerja' ? 'active' : ''}" style="${status === 'denda_kerja' ? 'border: 2px solid white;' : ''}" onclick="setStatus('${member.name}', 'denda_kerja')">🧹 Kerja</button>
                         <button class="btn btn-secondary ${status === 'denda_bayar' ? 'active' : ''}" style="background:#ef4444; ${status === 'denda_bayar' ? 'border: 2px solid white;' : ''}" onclick="setStatus('${member.name}', 'denda_bayar')">💸 Bayar</button>
                    </div>
                    <div style="text-align:center; font-size: 0.7rem; color: #888; margin-top: 4px;">(Klik untuk merubah)</div>`;
            }
        }

        // Final UI Assembly
        let rightSide = '';
        // Show action if 'belum' OR if it's a penalty status that can be revised
        if (currentUser && (isMe || isLeader(currentUser)) && (status === 'belum' || (appState.isLate && (status === 'denda_kerja' || status === 'denda_bayar')))) {
            rightSide = actionHtml;
        } else {
            rightSide = `<div>${statusHtml}${timeInfo}</div>`;
        }

        div.innerHTML = `
            <div class="card-header">
                <div class="avatar">${initials}</div>
                <div class="info">
                    <div class="name">${member.name} ${leaderIcon}</div>
                    <div class="role">${taskName}</div>
                </div>
            </div>
            <div class="card-body">
                ${rightSide}
            </div>
        `;
        memberListEl.appendChild(div);
    });
}

function isLeader(name) {
    if (!name) return false;
    for (const groupId in groups) {
        if (groups[groupId].leader === name) return true;
    }
    return false;
}

// Start
// --- CUSTOM ALERT ---
function showAlert(title, message, type = 'info') {
    alertTitle.textContent = title;
    alertMessage.innerHTML = message;

    // Set Icon
    if (type === 'success') alertIcon.textContent = '✅';
    else if (type === 'error') alertIcon.textContent = '❌';
    else if (type === 'info') alertIcon.textContent = '🔑';
    else alertIcon.textContent = '✨';

    alertModal.classList.remove('hidden');
}

// Start
init();
