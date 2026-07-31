const API_URL = (window.location.protocol.startsWith('http')) 
    ? window.location.origin 
    : "http://localhost:8000";

let allExpenses = [];
let allProducts = [];
let allBorrows = [];
let activeCategoryFilter = "all";

// Initialize Page
document.addEventListener("DOMContentLoaded", () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById("expense-date");
    if (dateInput) dateInput.value = todayStr;

    const bDate = document.getElementById("borrowed-date");
    if (bDate) bDate.value = todayStr;

    const lDate = document.getElementById("lend-date");
    if (lDate) lDate.value = todayStr;

    const qDate = document.getElementById("quick-expense-date");
    if (qDate) qDate.value = todayStr;

    // Set current month in filter dropdown
    const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
    const reportMonth = document.getElementById("report-month");
    if (reportMonth) reportMonth.value = currentMonth;

    populateYearOptions();
    fetchData();

    // Set initial view state explicitly
    switchView('dashboard');

    // Attach explicit click handlers to menu items as backup
    const menuItems = document.querySelectorAll(".sidebar .menu-item");
    menuItems.forEach(item => {
        const id = item.id.replace("menu-", "");
        item.addEventListener("click", (e) => {
            e.stopPropagation();
            switchView(id);
        });
    });
});

function populateYearOptions() {
    const currentYear = new Date().getFullYear();
    const select = document.getElementById("report-year");
    select.innerHTML = "";
    for (let y = currentYear; y >= currentYear - 5; y--) {
        const opt = document.createElement("option");
        opt.value = y;
        opt.textContent = y;
        select.appendChild(opt);
    }
}

window.toggleSubMenu = function(id) {
    const submenu = document.getElementById(id);
    const arrow = document.getElementById(`arrow-${id}`);
    if (submenu) {
        submenu.classList.toggle("open");
        if (arrow) {
            if (submenu.classList.contains("open")) {
                arrow.style.transform = "rotate(180deg)";
            } else {
                arrow.style.transform = "rotate(0deg)";
            }
        }
    }
};

// View Toggling logic
window.switchView = function(viewId) {
    const views = document.querySelectorAll(".page-view");
    views.forEach(v => {
        v.classList.remove("active");
        v.style.display = "none";
    });

    const targetView = document.getElementById(`view-${viewId}`);
    if (targetView) {
        targetView.classList.add("active");
        targetView.style.display = "block";
    }

    const menuItems = document.querySelectorAll(".sidebar .menu-item");
    menuItems.forEach(item => item.classList.remove("active"));

    const targetMenuItem = document.getElementById(`menu-${viewId}`);
    if (targetMenuItem) targetMenuItem.classList.add("active");

    const sidebar = document.getElementById("app-sidebar");
    if (sidebar) sidebar.classList.remove("show");

    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.toggleMobileSidebar = function() {
    const sidebar = document.getElementById("app-sidebar");
    if (sidebar) sidebar.classList.toggle("show");
};

function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;

    let icon = '<i class="fa-solid fa-circle-check" style="color: var(--accent-emerald);"></i>';
    if (type === "error") {
        icon = '<i class="fa-solid fa-circle-xmark" style="color: var(--accent-rose);"></i>';
    }

    toast.innerHTML = `${icon}<span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => toast.classList.add("show"), 50);

    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 400);
    }, 3000);
}

function showModal(id) {
    document.getElementById(id).classList.add("show");
}

function closeModal(id) {
    document.getElementById(id).classList.remove("show");
}

function togglePriceTracking() {
    const checkbox = document.getElementById("track-price");
    const fields = document.getElementById("price-tracking-fields");
    if (checkbox.checked) {
        fields.classList.add("show");
        fetchProducts();
    } else {
        fields.classList.remove("show");
        resetPriceTrackingFields();
    }
}

function resetPriceTrackingFields() {
    document.getElementById("existing-products").value = "";
    document.getElementById("product-name").value = "";
    document.getElementById("product-name").disabled = false;
    document.getElementById("product-quantity").value = "";
    document.getElementById("product-unit").value = "";
    document.getElementById("product-unit").disabled = false;
    document.getElementById("product-shop").value = "";
}

async function fetchProducts() {
    try {
        const res = await fetch(`${API_URL}/api/products/`);
        if (res.ok) {
            allProducts = await res.json();
            const select = document.getElementById("existing-products");
            select.innerHTML = '<option value="">-- Add New Product --</option>';
            allProducts.forEach(prod => {
                const opt = document.createElement("option");
                opt.value = prod.ProductID;
                opt.textContent = `${prod.ProductName} (${prod.Unit})`;
                select.appendChild(opt);
            });
        }
    } catch (err) {
        console.error("Error fetching products", err);
    }
}

function handleProductSelect() {
    const selectId = document.getElementById("existing-products").value;
    const nameInput = document.getElementById("product-name");
    const unitInput = document.getElementById("product-unit");

    if (selectId) {
        const prod = allProducts.find(p => p.ProductID == selectId);
        if (prod) {
            nameInput.value = prod.ProductName;
            nameInput.disabled = true;
            unitInput.value = prod.Unit;
            unitInput.disabled = true;
        }
    } else {
        nameInput.value = "";
        nameInput.disabled = false;
        unitInput.value = "";
        unitInput.disabled = false;
    }
}

async function fetchData() {
    try {
        const [expRes, repRes, borRes] = await Promise.all([
            fetch(`${API_URL}/api/expenses/`),
            fetch(`${API_URL}/api/reports/`),
            fetch(`${API_URL}/api/borrows/`)
        ]);

        if (expRes.ok && repRes.ok && borRes.ok) {
            allExpenses = await expRes.json();
            const reports = await repRes.json();
            allBorrows = await borRes.json();

            renderExpensesTable();
            renderDeleteTable();
            renderBorrowsTables();
            searchUpdateBorrowRecords();
            renderCategoryList(allExpenses);
            renderDashboard(reports);

            // Render category-wise breakdowns
            calculateFullCategoryReport(reports.categories);
            calculateMonthlyCategoryReport();
        } else {
            showToast("Failed to load server data.", "error");
        }
    } catch (err) {
        showToast("Server connection error.", "error");
        console.error(err);
    }
}

function renderDeleteTable(list = allExpenses) {
    const body = document.getElementById("delete-table-body");
    if (!body) return;

    if (list.length === 0) {
        body.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-secondary); padding: 2.5rem 0;">No expense records available to delete.</td></tr>`;
        return;
    }

    body.innerHTML = "";
    list.forEach(exp => {
        const tr = document.createElement("tr");
        const shopDisplay = exp.Shop ? exp.Shop : `<span style="color: var(--text-secondary); font-size: 0.85rem;">-</span>`;

        tr.innerHTML = `
            <td style="font-weight: 700; color: var(--accent-rose);">#${exp.ID}</td>
            <td>${exp.Date}</td>
            <td><span class="badge badge-category">${exp.Category}</span></td>
            <td>${exp.Description}</td>
            <td>${shopDisplay}</td>
            <td style="font-weight: 600; color: white;">₹${parseFloat(exp.Amount).toFixed(2)}</td>
            <td style="text-align: right;">
                <button onclick="deleteExpense(${exp.ID})" style="background: none; border: none; padding: 0; color: var(--accent-rose); font-size: 0.95rem; cursor: pointer; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; box-shadow: none;">
                    <i class="fa-solid fa-trash-can"></i> Delete
                </button>
            </td>
        `;
        body.appendChild(tr);
    });
}

async function handleDirectDelete(e) {
    e.preventDefault();
    const input = document.getElementById("delete-expense-id");
    const id = parseInt(input.value);
    if (!id) return;

    await deleteExpense(id);
    input.value = "";
}

function renderBorrowsTables() {
    const borrowedBody = document.getElementById("borrowed-table-body");
    const lendBody = document.getElementById("lend-table-body");
    const borrowedSummary = document.getElementById("total-borrowed-summary");
    const lendSummary = document.getElementById("total-lend-summary");

    if (!borrowedBody || !lendBody) return;

    const borrowedList = allBorrows.filter(b => b.Type === "borrowed");
    const lendList = allBorrows.filter(b => b.Type === "lend");

    const totalBorrowed = borrowedList.filter(b => b.Status !== "Settled").reduce((sum, b) => sum + parseFloat(b.Amount || 0), 0);
    const totalLend = lendList.filter(b => b.Status !== "Settled").reduce((sum, b) => sum + parseFloat(b.Amount || 0), 0);

    if (borrowedSummary) borrowedSummary.textContent = `Total Pending: ₹${totalBorrowed.toFixed(2)}`;
    if (lendSummary) lendSummary.textContent = `Total Pending: ₹${totalLend.toFixed(2)}`;

    // Render Borrowed Table
    if (borrowedList.length === 0) {
        borrowedBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-secondary); padding: 2rem 0;">No borrowed records found.</td></tr>`;
    } else {
        borrowedBody.innerHTML = "";
        borrowedList.forEach(item => {
            const tr = document.createElement("tr");
            const isSettled = item.Status === "Settled";
            const statusBadge = isSettled
                ? `<span style="background: rgba(16,185,129,0.15); color: var(--accent-emerald); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-circle-check"></i> Settled</span>`
                : `<span style="background: rgba(244,63,94,0.15); color: var(--accent-rose); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-clock"></i> Pending</span>`;

            tr.innerHTML = `
                <td style="font-weight: 700; color: var(--text-secondary);">#${item.ID}</td>
                <td>${item.Date}</td>
                <td style="font-weight: 600; color: white;">${item.Person}</td>
                <td style="color: var(--text-secondary);">${item.Note || "-"}</td>
                <td style="font-weight: 700; color: var(--accent-rose);">₹${parseFloat(item.Amount).toFixed(2)}</td>
                <td>${statusBadge}</td>
                <td style="text-align: right;">
                    <div class="action-btns" style="justify-content: flex-end;">
                        <button class="action-btn" onclick="toggleBorrowStatus(${item.ID})" title="${isSettled ? 'Mark as Pending' : 'Mark as Settled'}" style="color: ${isSettled ? 'var(--accent-amber)' : 'var(--accent-emerald)'}">
                            <i class="fa-solid ${isSettled ? 'fa-rotate-left' : 'fa-check'}"></i>
                        </button>
                        <button class="action-btn delete-btn" onclick="deleteBorrow(${item.ID})" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                </td>
            `;
            borrowedBody.appendChild(tr);
        });
    }

    // Render Lend Table
    if (lendList.length === 0) {
        lendBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-secondary); padding: 2rem 0;">No lended records found.</td></tr>`;
    } else {
        lendBody.innerHTML = "";
        lendList.forEach(item => {
            const tr = document.createElement("tr");
            const isSettled = item.Status === "Settled";
            const statusBadge = isSettled
                ? `<span style="background: rgba(16,185,129,0.15); color: var(--accent-emerald); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-circle-check"></i> Settled</span>`
                : `<span style="background: rgba(245,158,11,0.15); color: var(--accent-amber); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-clock"></i> Pending</span>`;

            tr.innerHTML = `
                <td style="font-weight: 700; color: var(--text-secondary);">#${item.ID}</td>
                <td>${item.Date}</td>
                <td style="font-weight: 600; color: white;">${item.Person}</td>
                <td style="color: var(--text-secondary);">${item.Note || "-"}</td>
                <td style="font-weight: 700; color: var(--accent-emerald);">₹${parseFloat(item.Amount).toFixed(2)}</td>
                <td>${statusBadge}</td>
                <td style="text-align: right;">
                    <div class="action-btns" style="justify-content: flex-end;">
                        <button class="action-btn" onclick="toggleBorrowStatus(${item.ID})" title="${isSettled ? 'Mark as Pending' : 'Mark as Settled'}" style="color: ${isSettled ? 'var(--accent-amber)' : 'var(--accent-emerald)'}">
                            <i class="fa-solid ${isSettled ? 'fa-rotate-left' : 'fa-check'}"></i>
                        </button>
                        <button class="action-btn delete-btn" onclick="deleteBorrow(${item.ID})" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                </td>
            `;
            lendBody.appendChild(tr);
        });
    }
}

async function handleBorrowSubmit(e, type) {
    e.preventDefault();
    const person = document.getElementById(`${type}-person`).value.trim();
    const amount = document.getElementById(`${type}-amount`).value;
    const date = document.getElementById(`${type}-date`).value;
    const note = document.getElementById(`${type}-note`).value.trim();

    const payload = {
        Type: type,
        Person: person,
        Amount: amount,
        Date: date,
        Note: note,
        Status: "Pending"
    };

    try {
        const res = await fetch(`${API_URL}/api/borrows/`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            showToast(`${type === 'borrowed' ? 'Borrowed' : 'Lend'} entry added successfully.`);
            document.getElementById(`${type}-form`).reset();
            const todayStr = new Date().toISOString().split('T')[0];
            document.getElementById(`${type}-date`).value = todayStr;
            fetchData();
        } else {
            showToast("Failed to save entry.", "error");
        }
    } catch (err) {
        showToast("Server request error.", "error");
        console.error(err);
    }
}

async function toggleBorrowStatus(id) {
    const item = allBorrows.find(b => b.ID === id);
    if (!item) return;

    const newStatus = item.Status === "Settled" ? "Pending" : "Settled";
    try {
        const res = await fetch(`${API_URL}/api/borrows/${id}/`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ Status: newStatus })
        });

        if (res.ok) {
            showToast(`Status updated to ${newStatus}.`);
            fetchData();
        } else {
            showToast("Failed to update status.", "error");
        }
    } catch (err) {
        showToast("Server error.", "error");
        console.error(err);
    }
}

async function deleteBorrow(id) {
    if (!confirm(`Are you sure you want to delete borrow record #${id}?`)) return;

    try {
        const res = await fetch(`${API_URL}/api/borrows/${id}/`, {
            method: "DELETE"
        });

        if (res.ok) {
            showToast("Record deleted successfully.");
            fetchData();
        } else {
            showToast("Failed to delete record.", "error");
        }
    } catch (err) {
        showToast("Server error.", "error");
        console.error(err);
    }
}

// Search & Update Status (Option 3: Update Status)
function searchUpdateBorrowRecords() {
    const inputEl = document.getElementById("update-borrow-search");
    const bodyEl = document.getElementById("update-borrow-table-body");
    if (!inputEl || !bodyEl) return;

    const query = inputEl.value.trim().toLowerCase();
    const filtered = allBorrows.filter(b => {
        if (!query) return true;
        const matchesId = String(b.ID) === query || String(b.ID) === query.replace("#", "");
        const matchesPerson = b.Person && b.Person.toLowerCase().includes(query);
        return matchesId || matchesPerson;
    });

    if (filtered.length === 0) {
        bodyEl.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-secondary); padding: 2rem 0;">No matching borrow/lend records found.</td></tr>`;
        return;
    }

    bodyEl.innerHTML = "";
    filtered.forEach(item => {
        const tr = document.createElement("tr");
        const isSettled = item.Status === "Settled" || item.Status === "Complete";
        const isBorrowed = item.Type === "borrowed";
        const typeBadge = isBorrowed
            ? `<span class="badge" style="background: rgba(244,63,94,0.15); color: var(--accent-rose);">Borrowed</span>`
            : `<span class="badge" style="background: rgba(16,185,129,0.15); color: var(--accent-emerald);">Lend</span>`;

        const statusBadge = isSettled
            ? `<span style="background: rgba(16,185,129,0.15); color: var(--accent-emerald); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-circle-check"></i> Complete</span>`
            : `<span style="background: rgba(245,158,11,0.15); color: var(--accent-amber); padding: 4px 10px; border-radius: 12px; font-weight: 600; font-size: 0.85rem;"><i class="fa-solid fa-clock"></i> Pending</span>`;

        tr.innerHTML = `
            <td style="font-weight: 700; color: white;">#${item.ID}</td>
            <td>${typeBadge}</td>
            <td style="font-weight: 600; color: white;">${item.Person}</td>
            <td>${item.Date}</td>
            <td style="font-weight: 700; color: ${isBorrowed ? 'var(--accent-rose)' : 'var(--accent-emerald)'}">₹${parseFloat(item.Amount).toFixed(2)}</td>
            <td>${statusBadge}</td>
            <td style="text-align: right;">
                <button class="btn btn-secondary" onclick="selectBorrowForUpdate(${item.ID})" style="padding: 0.4rem 0.8rem; font-size: 0.85rem;">
                    <i class="fa-solid fa-pen-to-square"></i> Select & Update
                </button>
            </td>
        `;
        bodyEl.appendChild(tr);
    });
}

function selectBorrowForUpdate(id) {
    const item = allBorrows.find(b => b.ID === id);
    if (!item) return;

    document.getElementById("edit-borrow-id").value = item.ID;
    document.getElementById("edit-borrow-person").textContent = item.Person;
    document.getElementById("edit-borrow-amount").textContent = `₹${parseFloat(item.Amount).toFixed(2)}`;

    const typeBadge = document.getElementById("edit-borrow-type-badge");
    if (item.Type === "borrowed") {
        typeBadge.textContent = "Borrowed";
        typeBadge.style.background = "rgba(244,63,94,0.15)";
        typeBadge.style.color = "var(--accent-rose)";
    } else {
        typeBadge.textContent = "Lend";
        typeBadge.style.background = "rgba(16,185,129,0.15)";
        typeBadge.style.color = "var(--accent-emerald)";
    }

    const selectEl = document.getElementById("edit-borrow-status-select");
    selectEl.value = (item.Status === "Settled" || item.Status === "Complete") ? "Complete" : "Pending";

    const editorEl = document.getElementById("update-borrow-editor");
    editorEl.style.display = "block";
    editorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function saveBorrowStatusUpdate() {
    const id = parseInt(document.getElementById("edit-borrow-id").value);
    const newStatus = document.getElementById("edit-borrow-status-select").value;
    if (!id) return;

    try {
        const res = await fetch(`${API_URL}/api/borrows/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ Status: newStatus })
        });

        if (res.ok) {
            showToast(`Borrow record #${id} updated to ${newStatus}.`);
            document.getElementById("update-borrow-editor").style.display = "none";
            fetchData();
        } else {
            showToast("Failed to update record status.", "error");
        }
    } catch (err) {
        showToast("Server error.", "error");
        console.error(err);
    }
}

function renderCategoryList(expenses) {
    const categories = new Set(expenses.map(e => e.Category));
    const datalist = document.getElementById("categories-list");
    datalist.innerHTML = "";
    categories.forEach(cat => {
        const opt = document.createElement("option");
        opt.value = cat;
        datalist.appendChild(opt);
    });

    const filterTabs = document.getElementById("category-tabs");
    filterTabs.innerHTML = `<span class="filter-tab ${activeCategoryFilter === 'all' ? 'active' : ''}" onclick="setCategoryFilter('all')">All</span>`;
    categories.forEach(cat => {
        if (cat) {
            const tab = document.createElement("span");
            tab.className = `filter-tab ${activeCategoryFilter === cat ? 'active' : ''}`;
            tab.textContent = cat;
            tab.onclick = () => setCategoryFilter(cat);
            filterTabs.appendChild(tab);
        }
    });
}

function setCategoryFilter(cat) {
    activeCategoryFilter = cat;
    const tabs = document.querySelectorAll("#category-tabs .filter-tab");
    tabs.forEach(tab => {
        if (tab.textContent.toLowerCase() === cat.toLowerCase() || (cat === 'all' && tab.textContent.toLowerCase() === 'all')) {
            tab.classList.add("active");
        } else {
            tab.classList.remove("active");
        }
    });
    filterExpenses();
}

function filterExpenses() {
    const searchQuery = document.getElementById("search-input").value.toLowerCase();
    const filtered = allExpenses.filter(e => {
        const matchesSearch = e.Category.toLowerCase().includes(searchQuery) || 
                              e.Description.toLowerCase().includes(searchQuery) ||
                              (e.Shop && e.Shop.toLowerCase().includes(searchQuery));
        const matchesCategory = activeCategoryFilter === "all" || e.Category.toLowerCase() === activeCategoryFilter.toLowerCase();
        return matchesSearch && matchesCategory;
    });
    renderExpensesTable(filtered);
}

function renderExpensesTable(list = allExpenses) {
    const body = document.getElementById("expenses-table-body");
    if (list.length === 0) {
        body.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-secondary); padding: 3rem 0;">No matching expenses found.</td></tr>`;
        return;
    }

    body.innerHTML = "";
    list.forEach(exp => {
        const tr = document.createElement("tr");
        const isTracked = "ProductID" in exp;
        const trackingBadge = isTracked
            ? `<span class="badge badge-tracker" onclick="viewTrackerDetails(${exp.ID})"><i class="fa-solid fa-scale-balanced"></i> Yes (${exp.ProductName})</span>`
            : `<span style="color: var(--text-secondary); font-size: 0.85rem;">No</span>`;

        const shopDisplay = exp.Shop ? exp.Shop : `<span style="color: var(--text-secondary); font-size: 0.85rem;">-</span>`;

        tr.innerHTML = `
            <td>${exp.ID}</td>
            <td>${exp.Date}</td>
            <td><span class="badge badge-category">${exp.Category}</span></td>
            <td>${exp.Description}</td>
            <td>${shopDisplay}</td>
            <td style="font-weight: 600; color: white;">₹${parseFloat(exp.Amount).toFixed(2)}</td>
            <td>${trackingBadge}</td>
            <td style="text-align: right;">
                <div class="action-btns" style="justify-content: flex-end;">
                    <button class="action-btn edit-btn" onclick="editExpense(${exp.ID})" title="Edit"><i class="fa-solid fa-pen-to-square"></i></button>
                    <button class="action-btn delete-btn" onclick="deleteExpense(${exp.ID})" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            </td>
        `;
        body.appendChild(tr);
    });
}

function renderDashboard(reports) {
    const analytics = reports.analytics;

    document.getElementById("stat-total").textContent = `₹${parseFloat(analytics.totalExpense || 0).toFixed(2)}`;
    document.getElementById("stat-count").textContent = analytics.totalRecords || 0;
    document.getElementById("stat-avg").textContent = `₹${parseFloat(analytics.averageExpense || 0).toFixed(2)}`;

    const highestStr = analytics.highestExpense
        ? `${analytics.highestExpense.Category} - ₹${parseFloat(analytics.highestExpense.Amount).toFixed(2)}`
        : "None";
    document.getElementById("stat-highest").textContent = highestStr;

    const lowestStr = analytics.lowestExpense
        ? `${analytics.lowestExpense.Category} - ₹${parseFloat(analytics.lowestExpense.Amount).toFixed(2)}`
        : "None";
    document.getElementById("stat-lowest").textContent = lowestStr;

    // Render Dashboard Monthly Spending Chart
    renderDashboardMonthlyChart();

    // Render Comparison Area
    const comp = reports.comparison;
    const compContainer = document.getElementById("comparison-stats");
    const compIndicator = document.getElementById("comparison-indicator");
    const suggestionContainer = document.getElementById("suggestion-container");
    const suggestionText = document.getElementById("suggestion-text");

    if (!comp || !comp.available || (comp.currentTotal === 0 && comp.previousTotal === 0)) {
        compIndicator.innerHTML = "";
        compContainer.innerHTML = `<p style="color: var(--text-secondary); text-align: center; padding: 2rem 0;">No comparison data available.</p>`;
        suggestionContainer.style.display = "none";
    } else {
        let badgeClass = comp.increased ? "up" : "down";
        let badgeIcon = comp.increased ? "fa-arrow-trend-up" : "fa-arrow-trend-down";
        if (comp.difference === 0) {
            badgeClass = "down";
            badgeIcon = "fa-minus";
        }

        compIndicator.innerHTML = `
            <span class="comparison-badge ${badgeClass}">
                <i class="fa-solid ${badgeIcon}"></i> ${comp.percentage}%
            </span>
        `;

        compContainer.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 0.75rem; margin-top: 0.5rem;">
                <div style="display: flex; justify-content: space-between; font-size: 0.95rem;">
                    <span style="color: var(--text-secondary)">Previous Month (${comp.previousMonthName}):</span>
                    <span style="font-weight: 600; color: white;">₹${parseFloat(comp.previousTotal).toFixed(2)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 0.95rem;">
                    <span style="color: var(--text-secondary)">Current Month (${comp.currentMonthName}):</span>
                    <span style="font-weight: 600; color: white;">₹${parseFloat(comp.currentTotal).toFixed(2)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 0.95rem; border-top: 1px solid var(--glass-border); padding-top: 0.75rem;">
                    <span style="color: var(--text-secondary)">Difference:</span>
                    <span style="font-weight: 700; color: ${comp.increased ? 'var(--accent-rose)' : 'var(--accent-emerald)'}">
                        ${comp.increased ? '+' : '-'}₹${parseFloat(comp.difference).toFixed(2)}
                    </span>
                </div>
            </div>
        `;

        if (comp.suggestion) {
            suggestionContainer.style.display = "flex";
            suggestionText.textContent = comp.suggestion;
        } else {
            suggestionContainer.style.display = "none";
        }
    }
}

function renderDashboardMonthlyChart() {
    const container = document.getElementById("dashboard-monthly-chart-container");
    if (!container) return;

    if (!allExpenses || allExpenses.length === 0) {
        container.innerHTML = `<p style="color: var(--text-secondary); font-size: 0.85rem;">No spending records available.</p>`;
        return;
    }

    // Aggregate spending by Month-Year
    const monthlyTotals = {};
    allExpenses.forEach(exp => {
        const parts = exp.Date.split(".");
        if (parts.length === 3) {
            const key = `${parts[1]}/${parts[2]}`;
            monthlyTotals[key] = (monthlyTotals[key] || 0) + parseFloat(exp.Amount);
        }
    });

    const entries = Object.entries(monthlyTotals);
    if (entries.length === 0) {
        container.innerHTML = `<p style="color: var(--text-secondary); font-size: 0.85rem;">No monthly history.</p>`;
        return;
    }

    const maxVal = Math.max(...Object.values(monthlyTotals));
    container.innerHTML = "";

    entries.forEach(([monthYear, amt]) => {
        const pct = (amt / maxVal) * 100;
        const wrapper = document.createElement("div");
        wrapper.className = "progress-bar-wrapper";
        wrapper.style.marginBottom = "0.75rem";
        wrapper.innerHTML = `
            <div class="progress-bar-info" style="font-size: 0.85rem;">
                <span style="font-weight: 600; color: var(--text-primary);">Month: ${monthYear}</span>
                <span style="font-weight: 700; color: var(--accent-purple);">₹${amt.toFixed(2)}</span>
            </div>
            <div class="progress-bar-outer" style="height: 8px;">
                <div class="progress-bar-inner" style="width: ${pct}%; background: linear-gradient(90deg, var(--accent-purple), var(--accent-blue));"></div>
            </div>
        `;
        container.appendChild(wrapper);
    });
}

const CATEGORY_COLORS = {
    "Entertainment": { bg: "linear-gradient(90deg, #a855f7, #ec4899)", icon: "fa-film", text: "#ec4899" },
    "Food": { bg: "linear-gradient(90deg, #f59e0b, #ef4444)", icon: "fa-utensils", text: "#f59e0b" },
    "Groceries": { bg: "linear-gradient(90deg, #10b981, #059669)", icon: "fa-basket-shopping", text: "#10b981" },
    "Shopping": { bg: "linear-gradient(90deg, #3b82f6, #6366f1)", icon: "fa-bag-shopping", text: "#3b82f6" },
    "Bills": { bg: "linear-gradient(90deg, #f43f5e, #e11d48)", icon: "fa-file-invoice-dollar", text: "#f43f5e" },
    "Travel": { bg: "linear-gradient(90deg, #06b6d4, #3b82f6)", icon: "fa-plane-departure", text: "#06b6d4" },
    "Health": { bg: "linear-gradient(90deg, #14b8a6, #10b981)", icon: "fa-notes-medical", text: "#14b8a6" }
};

function getCategoryStyle(cat) {
    return CATEGORY_COLORS[cat] || {
        bg: "linear-gradient(90deg, var(--accent-blue), var(--accent-purple))",
        icon: "fa-folder",
        text: "var(--accent-purple)"
    };
}

// Render full category report (Choice 8: Category Report)
function calculateFullCategoryReport(categories) {
    const container = document.getElementById("category-report-full-container");
    if (!categories || Object.keys(categories).length === 0) {
        container.innerHTML = `<p style="color: var(--text-secondary); text-align: center; padding: 2rem 0;">No category data available.</p>`;
        return;
    }

    container.innerHTML = "";
    const totalSum = Object.values(categories).reduce((a, b) => a + b, 0);
    const maxVal = Math.max(...Object.values(categories));
    const sorted = Object.entries(categories).sort((a, b) => b[1] - a[1]);

    sorted.forEach(([cat, val]) => {
        const barWidthPercentage = (val / maxVal) * 100;
        const totalSharePercentage = totalSum > 0 ? ((val / totalSum) * 100).toFixed(1) : 0;
        const style = getCategoryStyle(cat);

        const card = document.createElement("div");
        card.className = "category-stat-card";
        card.innerHTML = `
            <div class="category-stat-header">
                <div class="category-title-badge">
                    <div class="cat-icon-avatar" style="color: ${style.text}; background: rgba(255,255,255,0.05);">
                        <i class="fa-solid ${style.icon}"></i>
                    </div>
                    <div>
                        <span class="cat-name">${cat}</span>
                        <span class="cat-share">${totalSharePercentage}% of total spending</span>
                    </div>
                </div>
                <div class="cat-amount">₹${parseFloat(val).toFixed(2)}</div>
            </div>
            <div class="progress-bar-outer">
                <div class="progress-bar-inner" style="width: ${barWidthPercentage}%; background: ${style.bg};"></div>
            </div>
        `;
        container.appendChild(card);
    });
}

// Render filtered monthly category breakdown (Choice 9: Monthly Report)
function calculateMonthlyCategoryReport() {
    const month = document.getElementById("report-month").value;
    const year = document.getElementById("report-year").value;
    const container = document.getElementById("category-report-monthly-container");
    const filterTotalLabel = document.getElementById("filtered-report-total");

    let categoryTotals = {};
    let grandTotal = 0;

    allExpenses.forEach(exp => {
        const parts = exp.Date.split(".");
        if (parts.length === 3) {
            const expMonth = parts[1];
            const expYear = parts[2];

            if (expMonth === month && expYear === year) {
                const category = exp.Category;
                const amount = parseFloat(exp.Amount);
                categoryTotals[category] = (categoryTotals[category] || 0) + amount;
                grandTotal += amount;
            }
        }
    });

    filterTotalLabel.textContent = `Monthly Total: ₹${grandTotal.toFixed(2)}`;

    const sortedCategories = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);

    if (sortedCategories.length === 0) {
        container.innerHTML = `<p style="color: var(--text-secondary); text-align: center; padding: 3rem 0;">No expenses found for this month (${month}.${year}).</p>`;
        return;
    }

    container.innerHTML = "";
    const maxVal = Math.max(...Object.values(categoryTotals));

    sortedCategories.forEach(([cat, val]) => {
        const barWidthPercentage = (val / maxVal) * 100;
        const totalSharePercentage = grandTotal > 0 ? ((val / grandTotal) * 100).toFixed(1) : 0;
        const style = getCategoryStyle(cat);

        const card = document.createElement("div");
        card.className = "category-stat-card";
        card.innerHTML = `
            <div class="category-stat-header">
                <div class="category-title-badge">
                    <div class="cat-icon-avatar" style="color: ${style.text}; background: rgba(255,255,255,0.05);">
                        <i class="fa-solid ${style.icon}"></i>
                    </div>
                    <div>
                        <span class="cat-name">${cat}</span>
                        <span class="cat-share">${totalSharePercentage}% of monthly total</span>
                    </div>
                </div>
                <div class="cat-amount">₹${val.toFixed(2)}</div>
            </div>
            <div class="progress-bar-outer">
                <div class="progress-bar-inner" style="width: ${barWidthPercentage}%; background: ${style.bg};"></div>
            </div>
        `;
        container.appendChild(card);
    });
}

function openQuickAddModal() {
    const todayStr = new Date().toISOString().split('T')[0];
    const qDate = document.getElementById("quick-expense-date");
    if (qDate) qDate.value = todayStr;
    showModal("quick-add-modal");
}

async function handleQuickFormSubmit(e) {
    e.preventDefault();

    const date = document.getElementById("quick-expense-date").value;
    const category = document.getElementById("quick-expense-category").value.trim();
    const description = document.getElementById("quick-expense-description").value.trim();
    const shop = document.getElementById("quick-expense-shop").value.trim();
    const amount = document.getElementById("quick-expense-amount").value;

    const payload = {
        Date: date,
        Category: category,
        Description: description,
        Shop: shop,
        Amount: amount,
        TrackPrice: false
    };

    try {
        const res = await fetch(`${API_URL}/api/expenses/`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            showToast("Expense added successfully!");
            document.getElementById("quick-expense-form").reset();
            closeModal("quick-add-modal");
            fetchData();
        } else {
            showToast("Failed to save expense.", "error");
        }
    } catch (err) {
        showToast("Server request error.", "error");
        console.error(err);
    }
}

async function handleFormSubmit(e) {
    e.preventDefault();

    const editId = document.getElementById("edit-id").value;
    const date = document.getElementById("expense-date").value;
    const category = document.getElementById("expense-category").value.trim();
    const description = document.getElementById("expense-description").value.trim();
    const shopName = document.getElementById("expense-shop-name").value.trim();
    const amount = document.getElementById("expense-amount").value;
    const trackPrice = document.getElementById("track-price").checked;

    const payload = {
        Date: date,
        Category: category,
        Description: description,
        Shop: shopName,
        Amount: amount,
        TrackPrice: trackPrice
    };

    if (trackPrice) {
        payload.ProductID = document.getElementById("existing-products").value || null;
        payload.ProductName = document.getElementById("product-name").value.trim();
        payload.Quantity = document.getElementById("product-quantity").value;
        payload.Unit = document.getElementById("product-unit").value.trim();
        payload.Shop = shopName || document.getElementById("product-shop").value.trim();
    }

    try {
        let res;
        if (editId) {
            res = await fetch(`${API_URL}/api/expenses/${editId}/`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
        } else {
            res = await fetch(`${API_URL}/api/expenses/`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
        }

        if (res.ok) {
            const result = await res.json();
            showToast(editId ? "Expense updated successfully." : "Expense added successfully.");
            resetForm();
            fetchData();
            switchView("history");

            if (!editId && result.inflationAlert) {
                displayInflationAlert(result.inflationAlert);
            }
        } else {
            showToast("Failed to save expense.", "error");
        }
    } catch (err) {
        showToast("Server request error.", "error");
        console.error(err);
    }
}

function displayInflationAlert(alert) {
    const body = document.getElementById("insight-modal-body");

    if (alert.type === "first") {
        body.innerHTML = `
            <div class="alert-icon-ring info">
                <i class="fa-solid fa-circle-info"></i>
            </div>
            <h2>New Price Tracked</h2>
            <p style="color: var(--text-secondary); margin-top: 0.5rem;">${alert.message}</p>
        `;
    } else if (alert.type === "inflation" || alert.type === "shrinkflation") {
        body.innerHTML = `
            <div class="alert-icon-ring inflation">
                <i class="fa-solid fa-circle-exclamation"></i>
            </div>
            <h2>${alert.message}</h2>
            <p style="color: var(--text-secondary); margin-top: 0.25rem;">
                <strong>${alert.productName}</strong> at ${alert.shop}
            </p>
            <div class="alert-stat">
                <div>
                    <span class="stat-label">Old Price</span>
                    <div class="alert-stat-val">₹${alert.previousUnitPrice.toFixed(2)}/${alert.unit}</div>
                </div>
                <div>
                    <span class="stat-label">New Price</span>
                    <div class="alert-stat-val" style="color: var(--accent-rose)">₹${alert.currentUnitPrice.toFixed(2)}/${alert.unit}</div>
                </div>
            </div>
            <p style="font-weight: 600; font-size: 1.1rem; color: var(--accent-rose);">
                Unit price increased by ${alert.percentage}%
            </p>
            ${alert.quantityReducedBy ? `<p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 0.25rem;">Quantity reduced by ${alert.quantityReducedBy}% (Shrinkflation)</p>` : ""}
        `;
    } else if (alert.type === "reduction") {
        body.innerHTML = `
            <div class="alert-icon-ring reduction">
                <i class="fa-solid fa-circle-chevron-down"></i>
            </div>
            <h2>${alert.message}</h2>
            <p style="color: var(--text-secondary); margin-top: 0.25rem;">
                <strong>${alert.productName}</strong> at ${alert.shop}
            </p>
            <div class="alert-stat">
                <div>
                    <span class="stat-label">Old Price</span>
                    <div class="alert-stat-val">₹${alert.previousUnitPrice.toFixed(2)}/${alert.unit}</div>
                </div>
                <div>
                    <span class="stat-label">New Price</span>
                    <div class="alert-stat-val" style="color: var(--accent-emerald)">₹${alert.currentUnitPrice.toFixed(2)}/${alert.unit}</div>
                </div>
            </div>
            <p style="font-weight: 600; font-size: 1.1rem; color: var(--accent-emerald);">
                Unit price decreased by ${alert.percentage}%
            </p>
        `;
    } else {
        body.innerHTML = `
            <div class="alert-icon-ring info">
                <i class="fa-solid fa-check"></i>
            </div>
            <h2>Stable Prices</h2>
            <p style="color: var(--text-secondary); margin-top: 0.5rem;">No unit price difference detected for ${alert.productName}.</p>
        `;
    }

    showModal("insight-modal");
}

function viewTrackerDetails(id) {
    const exp = allExpenses.find(e => e.ID === id);
    if (!exp || !("ProductID" in exp)) return;

    const historicalSubset = allExpenses.filter(e => e.ID < exp.ID);
    let previousExpense = null;
    const currentShop = exp.Shop.trim().toLowerCase();

    for (let i = historicalSubset.length - 1; i >= 0; i--) {
        const old = historicalSubset[i];
        if (old.ProductID === exp.ProductID && (old.Shop.trim().toLowerCase() === currentShop)) {
            previousExpense = old;
            break;
        }
    }

    if (!previousExpense) {
        displayInflationAlert({
            type: "first",
            message: `First price record for ${exp.ProductName} at ${exp.Shop}.`,
            productName: exp.ProductName,
            shop: exp.Shop
        });
    } else {
        const prevUnitPrice = previousExpense.Amount / previousExpense.Quantity;
        const currUnitPrice = exp.Amount / exp.Quantity;
        const diff = currUnitPrice - prevUnitPrice;
        const percentage = (Math.abs(diff) / prevUnitPrice) * 100;

        let alert = {
            productName: exp.ProductName,
            shop: exp.Shop,
            previousUnitPrice: prevUnitPrice,
            currentUnitPrice: currUnitPrice,
            unit: exp.Unit,
            percentage: parseFloat(percentage.toFixed(2))
        };

        if (exp.Quantity < previousExpense.Quantity && exp.Amount >= previousExpense.Amount) {
            alert.type = "shrinkflation";
            alert.message = "Shrinkflation Alert";
            alert.quantityReducedBy = parseFloat(((previousExpense.Quantity - exp.Quantity) / previousExpense.Quantity * 100).toFixed(2));
        } else if (diff > 0) {
            alert.type = "inflation";
            alert.message = "Inflation Alert";
        } else if (diff < 0) {
            alert.type = "reduction";
            alert.message = "Price Reduction Alert";
        } else {
            alert.type = "none";
            alert.message = "No price change.";
        }

        displayInflationAlert(alert);
    }
}

function editExpense(id) {
    const exp = allExpenses.find(e => e.ID === id);
    if (!exp) return;

    switchView("add-expense");

    document.getElementById("edit-id").value = exp.ID;

    const parts = exp.Date.split(".");
    if (parts.length === 3) {
        document.getElementById("expense-date").value = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else {
        document.getElementById("expense-date").value = exp.Date;
    }

    document.getElementById("expense-category").value = exp.Category;
    document.getElementById("expense-description").value = exp.Description;
    document.getElementById("expense-shop-name").value = exp.Shop || "";
    document.getElementById("expense-amount").value = exp.Amount;

    const hasTracking = "ProductID" in exp;
    document.getElementById("track-price").checked = hasTracking;

    const fields = document.getElementById("price-tracking-fields");
    if (hasTracking) {
        fields.classList.add("show");
        fetchProducts().then(() => {
            document.getElementById("existing-products").value = exp.ProductID || "";
            document.getElementById("product-name").value = exp.ProductName || "";
            document.getElementById("product-name").disabled = true;
            document.getElementById("product-quantity").value = exp.Quantity || "";
            document.getElementById("product-unit").value = exp.Unit || "";
            document.getElementById("product-unit").disabled = true;
            document.getElementById("product-shop").value = exp.Shop || "";
        });
    } else {
        fields.classList.remove("show");
        resetPriceTrackingFields();
    }

    document.getElementById("form-title-text").innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Edit Expense #${exp.ID}`;
    document.getElementById("submit-btn").textContent = "Update Expense";
    document.getElementById("cancel-edit-btn").style.display = "block";
}

function resetForm() {
    document.getElementById("edit-id").value = "";
    document.getElementById("expense-form").reset();
    const todayStr = new Date().toISOString().split('T')[0];
    document.getElementById("expense-date").value = todayStr;

    document.getElementById("track-price").checked = false;
    document.getElementById("price-tracking-fields").classList.remove("show");
    resetPriceTrackingFields();

    document.getElementById("form-title-text").innerHTML = `<i class="fa-solid fa-circle-plus"></i> Add Expense`;
    document.getElementById("submit-btn").textContent = "Save Expense";
    document.getElementById("cancel-edit-btn").style.display = "none";
}

async function deleteExpense(id) {
    if (!confirm(`Are you sure you want to delete expense #${id}?`)) return;

    try {
        const res = await fetch(`${API_URL}/api/expenses/${id}/`, {
            method: "DELETE"
        });

        if (res.ok) {
            showToast("Expense deleted successfully.");
            if (document.getElementById("edit-id").value == id) {
                resetForm();
            }
            fetchData();
        } else {
            showToast("Failed to delete expense.", "error");
        }
    } catch (err) {
        showToast("Server request error.", "error");
        console.error(err);
    }
}

// PDF Export Functionality
window.exportExpensesPDF = function() {
    if (!allExpenses || allExpenses.length === 0) {
        showToast("No expense data available to export.", "error");
        return;
    }

    showToast("Generating PDF report...");

    const totalAmount = allExpenses.reduce((sum, e) => sum + parseFloat(e.Amount || 0), 0);
    const currentDate = new Date().toLocaleDateString('en-GB');

    // Create hidden HTML element for PDF formatting
    const element = document.createElement("div");
    element.style.padding = "20px";
    element.style.fontFamily = "'Helvetica', 'Arial', sans-serif";
    element.style.color = "#1e293b";
    element.style.background = "#ffffff";

    let rowsHtml = allExpenses.map((exp, index) => {
        const shop = exp.Shop ? exp.Shop : "-";
        const tracked = exp.ProductName ? `Yes (${exp.ProductName})` : "No";
        return `
            <tr style="background: ${index % 2 === 0 ? '#f8fafc' : '#ffffff'}; border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 10px; font-weight: bold; color: #475569;">#${exp.ID}</td>
                <td style="padding: 10px;">${exp.Date}</td>
                <td style="padding: 10px;"><span style="background: #e0e7ff; color: #4338ca; padding: 3px 8px; border-radius: 12px; font-size: 12px; font-weight: 600;">${exp.Category}</span></td>
                <td style="padding: 10px;">${exp.Description}</td>
                <td style="padding: 10px;">${shop}</td>
                <td style="padding: 10px; font-size: 12px; color: #64748b;">${tracked}</td>
                <td style="padding: 10px; font-weight: bold; text-align: right; color: #0f172a;">₹${parseFloat(exp.Amount).toFixed(2)}</td>
            </tr>
        `;
    }).join("");

    element.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #6366f1; padding-bottom: 15px; margin-bottom: 20px;">
            <div>
                <h1 style="margin: 0; font-size: 24px; color: #4f46e5; font-weight: 800;">Expense Tracker Report</h1>
                <p style="margin: 5px 0 0; color: #64748b; font-size: 13px;">Generated on: ${currentDate}</p>
            </div>
            <div style="text-align: right;">
                <span style="font-size: 12px; color: #64748b;">Total Expenses</span>
                <h2 style="margin: 0; color: #10b981; font-size: 22px; font-weight: 800;">₹${totalAmount.toFixed(2)}</h2>
            </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px;">
            <thead>
                <tr style="background: #4f46e5; color: #ffffff; text-align: left;">
                    <th style="padding: 10px; border-top-left-radius: 6px;">ID</th>
                    <th style="padding: 10px;">Date</th>
                    <th style="padding: 10px;">Category</th>
                    <th style="padding: 10px;">Description</th>
                    <th style="padding: 10px;">Shop Name</th>
                    <th style="padding: 10px;">Price Tracked</th>
                    <th style="padding: 10px; text-align: right; border-top-right-radius: 6px;">Amount</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table>

        <div style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 15px; display: flex; justify-content: space-between; font-size: 12px; color: #94a3b8;">
            <span>ExpenseTracker JSON System</span>
            <span>Total Records: ${allExpenses.length}</span>
        </div>
    `;

    const opt = {
        margin:       [10, 10, 10, 10],
        filename:     `Expense_Report_${new Date().toISOString().split('T')[0]}.pdf`,
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2 },
        jsPDF:        { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };

    if (window.html2pdf) {
        html2pdf().set(opt).from(element).save().then(() => {
            showToast("PDF report downloaded successfully!");
        }).catch(err => {
            showToast("Error downloading PDF.", "error");
            console.error(err);
        });
    } else {
        // Fallback printable view
        const printWin = window.open('', '_blank');
        printWin.document.write(`<html><head><title>Expense Report</title></head><body>${element.innerHTML}</body></html>`);
        printWin.document.close();
        printWin.print();
    }
};
