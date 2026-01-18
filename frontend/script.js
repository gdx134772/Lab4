const API_URL = "http://localhost:3000";
let allTasks = []; // Przechowujemy zadania lokalnie do filtrowania
let currentFilter = 'all';
let currentEditId = null;

// --- DARK MODE ---
const toggleSwitch = document.querySelector('.theme-switch input[type="checkbox"]');
const currentTheme = localStorage.getItem('theme');

if (currentTheme) {
    document.documentElement.setAttribute('data-theme', currentTheme);
    if (currentTheme === 'dark') toggleSwitch.checked = true;
}

toggleSwitch.addEventListener('change', function(e) {
    if (e.target.checked) {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('theme', 'dark');
    } else {
        document.documentElement.setAttribute('data-theme', 'light');
        localStorage.setItem('theme', 'light');
    }
});

// --- AUTORYZACJA (Bez zmian w logice) ---
async function handleLogin() {
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    try {
        const res = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({email, password})
        });
        const data = await res.json();
        if(res.ok) {
            localStorage.setItem('token', data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
            showApp();
        } else showMessage(data.error);
    } catch(e) { showMessage("Błąd serwera"); }
}

async function handleRegister() {
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    try {
        const res = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({email, password})
        });
        if(res.ok) showMessage("Zarejestrowano! Zaloguj się.");
        else showMessage((await res.json()).error);
    } catch(e) { showMessage("Błąd serwera"); }
}

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    location.reload();
}

// --- ZADANIA ---

async function loadTasks() {
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}/tasks`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });

    if (res.ok) {
        allTasks = await res.json();
        renderTasks(); // Wyświetl z uwzględnieniem filtra
    }
}

function renderTasks() {
    const list = document.getElementById('tasks-list');
    list.innerHTML = '';

    let filtered = allTasks;
    if (currentFilter === 'active') filtered = allTasks.filter(t => !t.completed);
    if (currentFilter === 'completed') filtered = allTasks.filter(t => t.completed);

    // Statystyki
    document.getElementById('total-count').innerText = allTasks.length;
    document.getElementById('done-count').innerText = allTasks.filter(t => t.completed).length;

    filtered.forEach(task => {
        const li = document.createElement('li');
        li.className = `task-item priority-${task.priority} ${task.completed ? 'completed' : ''}`;
        const dateDisplay = task.due_date ? `📅 ${task.due_date}` : '';

        li.innerHTML = `
            <div class="task-content" onclick="toggleTask('${task.id}', ${!task.completed})">
                <div class="task-title">
                    ${task.completed ? '✅' : '⬜'} 
                    <strong>${task.title}</strong>
                </div>
                <small class="task-meta">
                    ${task.category} | ${task.priority} | ${dateDisplay}
                </small>
            </div>

            <div class="task-actions">
                <button class="action-btn edit-btn" onclick="openEditModal('${task.id}')" title="Edytuj">✏️</button>
                <button class="action-btn delete-btn" onclick="deleteTask('${task.id}')" title="Usuń">🗑️</button>
            </div>
        `;
        list.appendChild(li);
    });
}

function filterTasks(type) {
    currentFilter = type;
    // Aktualizacja przycisków
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`filter-${type}`).classList.add('active');
    renderTasks();
}

async function addTask() {
    const title = document.getElementById('new-task-title').value;
    const priority = document.getElementById('new-task-priority').value;
    const category = document.getElementById('new-task-category').value;
    const date = document.getElementById('new-task-date').value;
    const token = localStorage.getItem('token');

    const res = await fetch(`${API_URL}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ title, priority, category, due_date: date })
    });

    if (res.ok) {
        document.getElementById('new-task-title').value = '';
        loadTasks();
    }
}

async function toggleTask(id, status) {
    const token = localStorage.getItem('token');
    await fetch(`${API_URL}/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ completed: status })
    });
    loadTasks();
}

async function deleteTask(id) {
    if(!confirm("Usunąć?")) return;
    const token = localStorage.getItem('token');
    await fetch(`${API_URL}/tasks/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
    });
    loadTasks();
}

// --- ADMIN I HELPERS ---
// (Tu funkcje loadUsers, deleteUser, showApp, showMessage bez większych zmian logicznych,
// tylko upewnij się, że są obecne jak w poprzednim kodzie)

function showApp() {
    const user = JSON.parse(localStorage.getItem('user'));
    document.getElementById('auth-section').style.display = 'none';
    document.getElementById('app-section').style.display = 'block';
    document.getElementById('user-info').innerText = `👤 ${user.email}`;
    if (user.role === 'admin') document.getElementById('admin-panel').style.display = 'block';
    loadTasks();
}

function showMessage(msg) {
    const el = document.getElementById('message');
    el.innerText = msg;
    setTimeout(() => el.innerText = '', 3000);
}

async function loadUsers() {
    const token = localStorage.getItem('token');
    const response = await fetch(`${API_URL}/admin/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (response.ok) {
        const users = await response.json();
        const list = document.getElementById('users-list');
        list.innerHTML = '';
        users.forEach(user => {
            const li = document.createElement('li');
            li.innerHTML = `${user.email} (${user.role})`;
            list.appendChild(li);
        });
    }
}

if (localStorage.getItem('token')) showApp();

// --- EDYCJA ZADAŃ ---

function openEditModal(id) {
    // Znajdź zadanie w lokalnej liście allTasks
    const task = allTasks.find(t => t.id === id);
    if (!task) return;

    currentEditId = id; // Zapisz ID edytowanego zadania

    // Wypełnij formularz obecnymi danymi
    document.getElementById('edit-title').value = task.title;
    document.getElementById('edit-priority').value = task.priority;
    document.getElementById('edit-category').value = task.category;
    document.getElementById('edit-date').value = task.due_date || '';

    // Pokaż modal
    document.getElementById('edit-modal').style.display = 'block';
}

function closeEditModal() {
    document.getElementById('edit-modal').style.display = 'none';
    currentEditId = null;
}

async function saveEditTask() {
    if (!currentEditId) return;

    const title = document.getElementById('edit-title').value;
    const priority = document.getElementById('edit-priority').value;
    const category = document.getElementById('edit-category').value;
    const date = document.getElementById('edit-date').value;
    const token = localStorage.getItem('token');

    const res = await fetch(`${API_URL}/tasks/${currentEditId}`, {
        method: 'PATCH',
        headers: { 
            'Content-Type': 'application/json', 
            'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ 
            title: title,
            priority: priority,
            category: category,
            due_date: date
        })
    });

    if (res.ok) {
        closeEditModal();
        loadTasks(); // Odśwież listę
    } else {
        alert("Błąd podczas edycji");
    }
}

// Zamknij modal klikając poza nim
window.onclick = function(event) {
    const modal = document.getElementById('edit-modal');
    if (event.target == modal) {
        closeEditModal();
    }
}