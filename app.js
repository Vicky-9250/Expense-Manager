const SUPABASE_URL = "https://yyafskqpmbocgfdivhlp.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_N_vbgNERz2L_GvHyezAddQ_-tPNa3oe";
const EXPENSES_TABLE = "expenses";

const CACHE_KEY = "expense-tracker-records-cache";
const CURRENCY_KEY = "expense-tracker-currency";

const VALID_CATEGORIES = [
  "Food & Dining",
  "Groceries",
  "Transport",
  "Bills & Utilities",
  "Rent & Housing",
  "Shopping",
  "Health & Medical",
  "Entertainment",
  "Other",
];

const VALID_PAYMENTS = ["UPI", "Cash", "Card", "Bank Transfer", "Other"];
const EXPORT_HEADERS = ["Date", "Expense", "Category", "Payment Method", "Amount", "Notes"];

const syncStatusEl = document.getElementById("sync-status");
const dbAlertEl = document.getElementById("db-alert");
const refreshBtn = document.getElementById("refresh-btn");

const authToggleBtn = document.getElementById("auth-toggle-btn");
const authPanel = document.getElementById("auth-panel");
const authCloseBtn = document.getElementById("auth-close-btn");
const authUserInfoEl = document.getElementById("auth-user-info");
const authForm = document.getElementById("auth-form");
const authEmailInput = document.getElementById("auth-email");
const authPasswordInput = document.getElementById("auth-password");
const signInBtn = document.getElementById("sign-in-btn");
const signUpBtn = document.getElementById("sign-up-btn");
const authSignedInEl = document.getElementById("auth-signed-in");
const signedInEmailEl = document.getElementById("signed-in-email");
const signOutBtn = document.getElementById("sign-out-btn");
const authMessageEl = document.getElementById("auth-message");

const form = document.getElementById("expense-form");
const formHeading = document.getElementById("form-heading");
const submitBtn = document.getElementById("submit-btn");
const cancelEditBtn = document.getElementById("cancel-edit");

const titleInput = document.getElementById("expense-title");
const amountInput = document.getElementById("expense-amount");
const dateInput = document.getElementById("expense-date");
const categorySelect = document.getElementById("expense-category");
const paymentSelect = document.getElementById("expense-payment");
const notesInput = document.getElementById("expense-notes");

const currencySelect = document.getElementById("currency-select");
const exportExcelBtn = document.getElementById("export-excel");
const exportCsvBtn = document.getElementById("export-csv");

const downloadTemplateBtn = document.getElementById("download-template");
const uploadExcelBtn = document.getElementById("upload-excel-btn");
const excelFileInput = document.getElementById("excel-file-input");
const importStatusEl = document.getElementById("import-status");

const filterMonthInput = document.getElementById("filter-month");
const toggleAllMonthsBtn = document.getElementById("toggle-all-months");
const filterCategorySelect = document.getElementById("filter-category");
const filterPaymentSelect = document.getElementById("filter-payment");
const filterSearchInput = document.getElementById("filter-search");

const kpiTotalEl = document.getElementById("kpi-total");
const kpiPeriodEl = document.getElementById("kpi-period");
const kpiCountEl = document.getElementById("kpi-count");
const kpiAverageEl = document.getElementById("kpi-average");
const kpiTopCategoryEl = document.getElementById("kpi-top-category");
const kpiTopShareEl = document.getElementById("kpi-top-share");

const categoryBreakdownEl = document.getElementById("category-breakdown");
const monthlyOverviewEl = document.getElementById("monthly-overview");
const tbodyEl = document.getElementById("expense-tbody");
const recordsCountEl = document.getElementById("records-count");
const emptyRecordsEl = document.getElementById("empty-records");

const supabaseClient =
  typeof window !== "undefined" && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
    : null;

let expenses = loadCachedExpenses();
let currency = loadCurrency();
let currentUser = null;
let showAllMonths = false;
let editingId = null;

function todayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function currentMonthISO() {
  return todayISO().slice(0, 7);
}

function loadCachedExpenses() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedExpenses() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(expenses));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCurrency() {
  return localStorage.getItem(CURRENCY_KEY) || "₹";
}

function setSyncStatus(state, label) {
  syncStatusEl.className = `sync-pill ${state}`;
  syncStatusEl.textContent = label;
}

function showDbAlert(message) {
  if (!message) {
    dbAlertEl.hidden = true;
    dbAlertEl.textContent = "";
    return;
  }
  dbAlertEl.hidden = false;
  dbAlertEl.textContent = message;
}

function showStatusBox(el, type, message, details = []) {
  el.hidden = false;
  el.className = `import-status ${type}`;
  el.innerHTML = "";

  const text = document.createElement("div");
  text.textContent = message;
  el.appendChild(text);

  if (details.length > 0) {
    const list = document.createElement("ul");
    details.slice(0, 5).forEach((detail) => {
      const li = document.createElement("li");
      li.textContent = detail;
      list.appendChild(li);
    });
    if (details.length > 5) {
      const more = document.createElement("li");
      more.textContent = `...and ${details.length - 5} more skipped row(s).`;
      list.appendChild(more);
    }
    el.appendChild(list);
  }
}

function showImportStatus(type, message, details = []) {
  showStatusBox(importStatusEl, type, message, details);
}

function mapRowFromDb(row) {
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    title: row.title || "",
    amount: Number(row.amount) || 0,
    date: String(row.expense_date || "").slice(0, 10),
    category: row.category || "Other",
    payment: row.payment_method ?? row.payment ?? "Other",
    notes: row.notes ?? row.nots ?? "",
    created_at: row.created_at || "",
  };
}

function buildDbPayload(item) {
  const payload = {
    title: item.title,
    amount: item.amount,
    category: item.category,
    payment_method: item.payment || "Other",
    expense_date: item.date,
    notes: item.notes || "",
  };
  if (currentUser) {
    payload.user_id = currentUser.id;
  }
  return payload;
}

function handleSupabaseError(error, actionLabel) {
  const msg = error?.message || "Unknown database error.";
  const code = error?.code || "";
  const isAuthOrRls =
    code === "42501" ||
    code === "23502" ||
    /row-level security|permission|jwt|auth|user_id/i.test(msg);
  const missingColMatch = msg.match(/Could not find the '([^']+)' column/i);

  setSyncStatus("error", "Sync Error");

  if (isAuthOrRls && !currentUser) {
    authPanel.hidden = false;
    showDbAlert(
      `Supabase blocked ${actionLabel}: "${msg}". Sign in below (if RLS is enabled) or disable RLS / allow public access on your 'expenses' table in Supabase.`
    );
  } else if (missingColMatch) {
    const colName = missingColMatch[1];
    showDbAlert(
      `Missing column '${colName}' in Supabase 'expenses' table. Run in Supabase SQL Editor: ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS ${colName} text;`
    );
  } else {
    showDbAlert(`Supabase error during ${actionLabel}: ${msg}`);
  }
}

function updateAuthUI() {
  if (currentUser) {
    authForm.hidden = true;
    authSignedInEl.hidden = false;
    signedInEmailEl.textContent = `Signed in as ${currentUser.email}`;
    authUserInfoEl.textContent = "Your entries are linked to your Supabase account.";
    authToggleBtn.textContent = "Account (Signed In)";
  } else {
    authForm.hidden = false;
    authSignedInEl.hidden = true;
    signedInEmailEl.textContent = "";
    authUserInfoEl.textContent = "Sign in if your table uses Row Level Security (RLS).";
    authToggleBtn.textContent = "Account";
  }
}

function formatMoney(value) {
  return `${currency}${Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function getSortedExpenses(list) {
  return [...list].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  });
}

function getFilteredExpenses() {
  const selectedMonth = filterMonthInput.value;
  const selectedCategory = filterCategorySelect.value;
  const selectedPayment = filterPaymentSelect.value;
  const query = filterSearchInput.value.trim().toLowerCase();

  return getSortedExpenses(
    expenses.filter((item) => {
      if (!showAllMonths && selectedMonth && !item.date.startsWith(selectedMonth)) {
        return false;
      }
      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (selectedPayment !== "all" && item.payment !== selectedPayment) {
        return false;
      }
      if (query) {
        const haystack = `${item.title} ${item.category} ${item.payment} ${item.notes || ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
  );
}

function resetForm() {
  editingId = null;
  form.reset();
  dateInput.value = todayISO();
  formHeading.textContent = "Add New Expense";
  submitBtn.textContent = "Save Expense";
  cancelEditBtn.hidden = true;
}

function startEdit(expense) {
  editingId = expense.id;
  titleInput.value = expense.title;
  amountInput.value = expense.amount;
  dateInput.value = expense.date;
  categorySelect.value = VALID_CATEGORIES.includes(expense.category)
    ? expense.category
    : "Other";
  paymentSelect.value = VALID_PAYMENTS.includes(expense.payment)
    ? expense.payment
    : "Other";
  notesInput.value = expense.notes || "";

  formHeading.textContent = "Edit Expense";
  submitBtn.textContent = "Update Expense";
  cancelEditBtn.hidden = false;
  titleInput.focus();
}

async function fetchExpensesFromSupabase() {
  if (!supabaseClient) {
    setSyncStatus("error", "Supabase SDK Offline");
    showDbAlert("Could not load Supabase client library. Check your internet connection.");
    return;
  }

  setSyncStatus("loading", "Syncing...");
  const { data, error } = await supabaseClient
    .from(EXPENSES_TABLE)
    .select("*")
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    handleSupabaseError(error, "loading expenses");
    return;
  }

  expenses = (data || []).map(mapRowFromDb);
  saveCachedExpenses();
  showDbAlert("");
  setSyncStatus("online", "Online · Supabase");
  render();
}

async function deleteExpense(id) {
  if (!supabaseClient) return;

  setSyncStatus("loading", "Deleting...");
  const { error } = await supabaseClient
    .from(EXPENSES_TABLE)
    .delete()
    .eq("id", id);

  if (error) {
    handleSupabaseError(error, "deleting expense");
    return;
  }

  expenses = expenses.filter((item) => item.id !== id);
  if (editingId === id) {
    resetForm();
  }
  saveCachedExpenses();
  showDbAlert("");
  setSyncStatus("online", "Online · Supabase");
  render();
}

function renderBarList(container, items, emptyMessage, isMonthly = false) {
  container.innerHTML = "";
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = emptyMessage;
    container.appendChild(empty);
    return;
  }

  const maxTotal = Math.max(...items.map((item) => item.total), 1);

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "bar-row";

    const meta = document.createElement("div");
    meta.className = "bar-meta";

    const title = document.createElement("span");
    title.className = "bar-title";
    title.textContent = item.label;

    const amount = document.createElement("span");
    amount.className = "bar-amount";
    amount.textContent = `${formatMoney(item.total)} · ${item.count} ${item.count === 1 ? "expense" : "expenses"}${item.suffix || ""}`;

    meta.append(title, amount);

    const track = document.createElement("div");
    track.className = "bar-track";

    const fill = document.createElement("div");
    fill.className = `bar-fill${isMonthly ? " monthly" : ""}`;
    fill.style.width = `${Math.max(4, (item.total / maxTotal) * 100)}%`;

    track.appendChild(fill);
    row.append(meta, track);
    container.appendChild(row);
  });
}

function renderKPIs(filtered) {
  const total = filtered.reduce((sum, item) => sum + item.amount, 0);
  const count = filtered.length;
  const average = count > 0 ? total / count : 0;

  kpiTotalEl.textContent = formatMoney(total);
  kpiCountEl.textContent = String(count);
  kpiAverageEl.textContent = formatMoney(average);
  kpiPeriodEl.textContent = showAllMonths
    ? "All recorded months"
    : formatMonthLabel(filterMonthInput.value);

  const byCategory = new Map();
  filtered.forEach((item) => {
    const current = byCategory.get(item.category) || { total: 0, count: 0 };
    current.total += item.amount;
    current.count += 1;
    byCategory.set(item.category, current);
  });

  const sortedCategories = Array.from(byCategory.entries())
    .map(([category, stats]) => ({
      label: category,
      total: stats.total,
      count: stats.count,
      suffix: total > 0 ? ` (${Math.round((stats.total / total) * 100)}%)` : "",
    }))
    .sort((a, b) => b.total - a.total);

  if (sortedCategories.length > 0) {
    const top = sortedCategories[0];
    const pct = total > 0 ? Math.round((top.total / total) * 100) : 0;
    kpiTopCategoryEl.textContent = top.label;
    kpiTopShareEl.textContent = `${formatMoney(top.total)} (${pct}% of total)`;
  } else {
    kpiTopCategoryEl.textContent = "—";
    kpiTopShareEl.textContent = "No expenses in view";
  }

  renderBarList(
    categoryBreakdownEl,
    sortedCategories,
    "Add expenses to see your category breakdown."
  );
}

function renderMonthlyOverview() {
  const byMonth = new Map();
  expenses.forEach((item) => {
    const monthKey = item.date.slice(0, 7);
    if (!monthKey) return;
    const current = byMonth.get(monthKey) || { total: 0, count: 0 };
    current.total += item.amount;
    current.count += 1;
    byMonth.set(monthKey, current);
  });

  const sortedMonths = Array.from(byMonth.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12)
    .map(([monthKey, stats]) => ({
      label: formatMonthLabel(monthKey),
      total: stats.total,
      count: stats.count,
    }));

  renderBarList(
    monthlyOverviewEl,
    sortedMonths,
    "Monthly totals will appear here once you add records.",
    true
  );
}

function renderTable(filtered) {
  tbodyEl.innerHTML = "";
  recordsCountEl.textContent = `${filtered.length} ${filtered.length === 1 ? "record" : "records"}`;
  emptyRecordsEl.hidden = filtered.length > 0;

  filtered.forEach((expense) => {
    const tr = document.createElement("tr");

    const dateTd = document.createElement("td");
    dateTd.textContent = expense.date;

    const titleTd = document.createElement("td");
    titleTd.textContent = expense.title;
    if (expense.notes) {
      const noteSpan = document.createElement("span");
      noteSpan.className = "expense-note";
      noteSpan.textContent = expense.notes;
      titleTd.appendChild(noteSpan);
    }

    const categoryTd = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = expense.category;
    categoryTd.appendChild(badge);

    const paymentTd = document.createElement("td");
    paymentTd.textContent = expense.payment || "Other";

    const amountTd = document.createElement("td");
    amountTd.className = "num";
    amountTd.textContent = formatMoney(expense.amount);

    const actionsTd = document.createElement("td");
    actionsTd.className = "actions-col";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "row-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => startEdit(expense));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "row-btn delete";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deleteExpense(expense.id));

    actionsTd.append(editBtn, deleteBtn);
    tr.append(dateTd, titleTd, categoryTd, paymentTd, amountTd, actionsTd);
    tbodyEl.appendChild(tr);
  });
}

function render() {
  const filtered = getFilteredExpenses();
  renderKPIs(filtered);
  renderMonthlyOverview();
  renderTable(filtered);
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function buildExportRows(records) {
  return records.map((item) => [
    item.date,
    item.title,
    item.category,
    item.payment || "Other",
    Number(item.amount.toFixed(2)),
    item.notes || "",
  ]);
}

function getExportFileStem() {
  return showAllMonths
    ? "expenses-all"
    : `expenses-${filterMonthInput.value || "export"}`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const filtered = getFilteredExpenses();
  if (filtered.length === 0) {
    alert("No expense records to export for the current filter.");
    return;
  }

  const rows = buildExportRows(filtered).map((row) => [
    row[0],
    row[1],
    row[2],
    row[3],
    row[4].toFixed(2),
    row[5],
  ]);

  const csvContent = [EXPORT_HEADERS, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, `${getExportFileStem()}.csv`);
}

function exportExcel() {
  const filtered = getFilteredExpenses();
  if (filtered.length === 0) {
    alert("No expense records to export for the current filter.");
    return;
  }
  if (typeof XLSX === "undefined") {
    alert("Excel library could not be loaded (offline). Using CSV export instead.");
    exportCsv();
    return;
  }

  const sheetData = [EXPORT_HEADERS, ...buildExportRows(filtered)];
  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  worksheet["!cols"] = [
    { wch: 13 },
    { wch: 28 },
    { wch: 20 },
    { wch: 16 },
    { wch: 12 },
    { wch: 30 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Expenses");
  XLSX.writeFile(workbook, `${getExportFileStem()}.xlsx`);
}

function downloadExcelTemplate() {
  if (typeof XLSX === "undefined") {
    const sampleRow = [todayISO(), "Groceries", "Groceries", "UPI", "450.00", "Weekly vegetables"];
    const csvContent = [EXPORT_HEADERS, sampleRow]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\n");
    triggerDownload(
      new Blob([csvContent], { type: "text/csv;charset=utf-8;" }),
      "expense-template.csv"
    );
    showImportStatus(
      "warning",
      "Downloaded CSV template (Excel library unavailable offline). Fill rows and upload it back."
    );
    return;
  }

  const templateSheet = XLSX.utils.aoa_to_sheet([EXPORT_HEADERS]);
  templateSheet["!cols"] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 20 },
    { wch: 18 },
    { wch: 12 },
    { wch: 30 },
  ];

  const today = todayISO();
  const guideRows = [
    ["How to Fill Your Expense Sheet"],
    ["1. Enter your expenses starting on row 2 of the 'Expenses' sheet."],
    ["2. Required columns: Date (YYYY-MM-DD or Excel date), Expense, Amount (> 0)."],
    ["3. Optional columns: Category, Payment Method, Notes."],
    ["4. Save the file and upload it using 'Upload Filled Excel'."],
    [],
    ["Example Rows (for reference only):"],
    EXPORT_HEADERS,
    [today, "Monthly Groceries", "Groceries", "UPI", 1250, "Supermarket"],
    [today, "Metro Card Recharge", "Transport", "Card", 500, ""],
    [],
    ["Valid Categories", "Valid Payment Methods"],
    ...Array.from(
      { length: Math.max(VALID_CATEGORIES.length, VALID_PAYMENTS.length) },
      (_, idx) => [VALID_CATEGORIES[idx] || "", VALID_PAYMENTS[idx] || ""]
    ),
  ];

  const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
  guideSheet["!cols"] = [
    { wch: 22 },
    { wch: 26 },
    { wch: 20 },
    { wch: 18 },
    { wch: 12 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, templateSheet, "Expenses");
  XLSX.utils.book_append_sheet(workbook, guideSheet, "How to Fill");
  XLSX.writeFile(workbook, "expense-template.xlsx");

  showImportStatus(
    "success",
    "Downloaded expense-template.xlsx. Fill your entries in the 'Expenses' sheet and upload it back."
  );
}

function isValidCalendarDate(year, month, day) {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatISODate(year, month, day) {
  if (!isValidCalendarDate(year, month, day)) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeDate(raw) {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (typeof XLSX !== "undefined" && XLSX.SSF && XLSX.SSF.parse_date_code) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed) {
        return formatISODate(parsed.y, parsed.m, parsed.d);
      }
    }
    const utcDate = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return formatISODate(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth() + 1,
      utcDate.getUTCDate()
    );
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatISODate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  const text = String(raw).trim();
  const isoMatch = text.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    return formatISODate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const dmyMatch = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (second > 12 && first <= 12) {
      return formatISODate(year, first, second);
    }
    return formatISODate(year, second, first);
  }

  const fallback = new Date(text);
  if (!Number.isNaN(fallback.getTime())) {
    return formatISODate(
      fallback.getFullYear(),
      fallback.getMonth() + 1,
      fallback.getDate()
    );
  }
  return null;
}

function normalizeAmount(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) / 100 : null;
  }
  const cleaned = String(raw ?? "")
    .replace(/[₹$€£,\s]/g, "")
    .trim();
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
}

function matchOption(raw, validOptions, fallback) {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return fallback;

  const exact = validOptions.find((opt) => opt.toLowerCase() === value);
  if (exact) return exact;

  const partial = validOptions.find(
    (opt) => opt.toLowerCase().includes(value) || value.includes(opt.toLowerCase())
  );
  return partial || fallback;
}

function parseCsvText(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (char === "\n" || char === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function findHeaderRow(rows) {
  for (let idx = 0; idx < Math.min(rows.length, 10); idx += 1) {
    const normalized = rows[idx].map((cell) => String(cell ?? "").trim().toLowerCase());
    const colMap = {
      date: normalized.findIndex((h) => ["date", "expense_date", "expense date"].includes(h)),
      title: normalized.findIndex((h) =>
        ["expense", "title", "name", "item", "description", "expense name"].includes(h)
      ),
      category: normalized.findIndex((h) => h === "category"),
      payment: normalized.findIndex((h) =>
        ["payment method", "payment_method", "payment", "mode", "paid via"].includes(h)
      ),
      amount: normalized.findIndex((h) => ["amount", "price", "cost", "total"].includes(h)),
      notes: normalized.findIndex((h) => ["notes", "note", "nots", "remarks"].includes(h)),
    };

    if (colMap.date !== -1 && colMap.title !== -1 && colMap.amount !== -1) {
      return { headerIndex: idx, colMap };
    }
  }
  return null;
}

function setMonthViewAfterImport(imported) {
  const uniqueMonths = new Set(imported.map((item) => item.date.slice(0, 7)));
  if (uniqueMonths.size === 1) {
    const [onlyMonth] = uniqueMonths;
    showAllMonths = false;
    toggleAllMonthsBtn.classList.remove("active");
    filterMonthInput.disabled = false;
    filterMonthInput.value = onlyMonth;
  } else if (uniqueMonths.size > 1) {
    showAllMonths = true;
    toggleAllMonthsBtn.classList.add("active");
    filterMonthInput.disabled = true;
  }
  filterCategorySelect.value = "all";
  filterPaymentSelect.value = "all";
  filterSearchInput.value = "";
}

async function importRows(rows) {
  if (!supabaseClient) {
    showImportStatus("error", "Supabase client is not loaded.");
    return;
  }

  const headerInfo = findHeaderRow(rows);
  if (!headerInfo) {
    showImportStatus(
      "error",
      "Could not find required columns (Date, Expense, Amount). Please use the downloaded Excel format."
    );
    return;
  }

  const { headerIndex, colMap } = headerInfo;
  const parsedRows = [];
  const skipped = [];

  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    const hasContent = row.some((cell) => String(cell ?? "").trim() !== "");
    if (!hasContent) continue;

    const excelRowNum = i + 1;
    const date = normalizeDate(row[colMap.date]);
    const title = String(row[colMap.title] ?? "").trim().slice(0, 120);
    const amount = normalizeAmount(row[colMap.amount]);

    if (!date) {
      skipped.push(`Row ${excelRowNum}: invalid or missing Date`);
      continue;
    }
    if (!title) {
      skipped.push(`Row ${excelRowNum}: missing Expense name`);
      continue;
    }
    if (!amount) {
      skipped.push(`Row ${excelRowNum}: invalid or missing Amount`);
      continue;
    }

    const category = matchOption(
      colMap.category !== -1 ? row[colMap.category] : "",
      VALID_CATEGORIES,
      "Other"
    );
    const payment = matchOption(
      colMap.payment !== -1 ? row[colMap.payment] : "",
      VALID_PAYMENTS,
      "Other"
    );
    const notes =
      colMap.notes !== -1 ? String(row[colMap.notes] ?? "").trim().slice(0, 250) : "";

    parsedRows.push({ title, amount, date, category, payment, notes });
  }

  if (parsedRows.length === 0) {
    showImportStatus("error", "No valid expense rows found in the uploaded file.", skipped);
    return;
  }

  uploadExcelBtn.disabled = true;
  uploadExcelBtn.textContent = "Uploading to Supabase...";
  setSyncStatus("loading", "Uploading...");

  try {
    const payloads = parsedRows.map(buildDbPayload);
    const { data, error } = await supabaseClient
      .from(EXPENSES_TABLE)
      .insert(payloads)
      .select();

    if (error) {
      handleSupabaseError(error, "uploading Excel expenses");
      showImportStatus("error", `Upload failed: ${error.message}`);
      return;
    }

    const inserted = (data || []).map(mapRowFromDb);
    expenses = [...inserted, ...expenses];
    saveCachedExpenses();
    setMonthViewAfterImport(inserted);
    showDbAlert("");
    setSyncStatus("online", "Online · Supabase");
    render();

    const summary = `Uploaded ${inserted.length} ${inserted.length === 1 ? "expense" : "expenses"} to Supabase!`;
    if (skipped.length > 0) {
      showImportStatus("warning", `${summary} (${skipped.length} skipped)`, skipped);
    } else {
      showImportStatus("success", summary);
    }
  } finally {
    uploadExcelBtn.disabled = false;
    uploadExcelBtn.textContent = "Upload Filled Excel (.xlsx / .csv)";
  }
}

async function handleExcelUpload(event) {
  const file = event.target.files && event.target.files[0];
  excelFileInput.value = "";
  if (!file) return;

  const isCsv = file.name.toLowerCase().endsWith(".csv");

  try {
    if (typeof XLSX !== "undefined") {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        showImportStatus("error", "The uploaded file has no sheets.");
        return;
      }
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        defval: "",
      });
      await importRows(rows);
    } else if (isCsv) {
      const text = await file.text();
      await importRows(parseCsvText(text));
    } else {
      showImportStatus(
        "error",
        "Excel reader could not load (offline). Please save your sheet as .csv or connect to the internet."
      );
    }
  } catch {
    showImportStatus(
      "error",
      "Failed to read the file. Please make sure it is a valid .xlsx, .xls, or .csv file."
    );
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;

  const title = titleInput.value.trim();
  const amount = Number.parseFloat(amountInput.value);
  const date = dateInput.value;
  const category = categorySelect.value;
  const payment = paymentSelect.value;
  const notes = notesInput.value.trim();

  if (!title || !date || !Number.isFinite(amount) || amount <= 0) {
    return;
  }

  submitBtn.disabled = true;
  const prevLabel = submitBtn.textContent;
  submitBtn.textContent = editingId ? "Updating..." : "Saving...";
  setSyncStatus("loading", "Saving...");

  try {
    const payload = buildDbPayload({ title, amount, date, category, payment, notes });

    if (editingId) {
      const { data, error } = await supabaseClient
        .from(EXPENSES_TABLE)
        .update(payload)
        .eq("id", editingId)
        .select()
        .single();

      if (error) {
        handleSupabaseError(error, "updating expense");
        return;
      }

      const updated = mapRowFromDb(data);
      expenses = expenses.map((item) => (item.id === editingId ? updated : item));
    } else {
      const { data, error } = await supabaseClient
        .from(EXPENSES_TABLE)
        .insert([payload])
        .select()
        .single();

      if (error) {
        handleSupabaseError(error, "saving expense");
        return;
      }

      expenses.unshift(mapRowFromDb(data));
    }

    saveCachedExpenses();
    if (!showAllMonths) {
      filterMonthInput.value = date.slice(0, 7);
    }
    showDbAlert("");
    setSyncStatus("online", "Online · Supabase");
    resetForm();
    render();
  } finally {
    submitBtn.disabled = false;
    if (submitBtn.textContent === "Saving..." || submitBtn.textContent === "Updating...") {
      submitBtn.textContent = prevLabel;
    }
  }
});

authToggleBtn.addEventListener("click", () => {
  authPanel.hidden = !authPanel.hidden;
});

authCloseBtn.addEventListener("click", () => {
  authPanel.hidden = true;
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;

  signInBtn.disabled = true;
  try {
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: authEmailInput.value.trim(),
      password: authPasswordInput.value,
    });
    if (error) {
      showStatusBox(authMessageEl, "error", error.message);
      return;
    }
    authMessageEl.hidden = true;
    authPanel.hidden = true;
  } finally {
    signInBtn.disabled = false;
  }
});

signUpBtn.addEventListener("click", async () => {
  if (!supabaseClient) return;
  const email = authEmailInput.value.trim();
  const password = authPasswordInput.value;
  if (!email || password.length < 6) {
    showStatusBox(authMessageEl, "warning", "Enter a valid email and a password (6+ characters).");
    return;
  }

  signUpBtn.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      showStatusBox(authMessageEl, "error", error.message);
      return;
    }
    if (data?.session) {
      showStatusBox(authMessageEl, "success", "Account created and signed in!");
    } else {
      showStatusBox(
        authMessageEl,
        "success",
        "Account created! Check your email to confirm (if confirmation is enabled in Supabase), then sign in."
      );
    }
  } finally {
    signUpBtn.disabled = false;
  }
});

signOutBtn.addEventListener("click", async () => {
  if (!supabaseClient) return;
  await supabaseClient.auth.signOut();
  authMessageEl.hidden = true;
});

cancelEditBtn.addEventListener("click", resetForm);
refreshBtn.addEventListener("click", fetchExpensesFromSupabase);

currencySelect.value = currency;
currencySelect.addEventListener("change", () => {
  currency = currencySelect.value;
  localStorage.setItem(CURRENCY_KEY, currency);
  render();
});

filterMonthInput.value = currentMonthISO();
filterMonthInput.addEventListener("change", () => {
  showAllMonths = false;
  toggleAllMonthsBtn.classList.remove("active");
  filterMonthInput.disabled = false;
  render();
});

toggleAllMonthsBtn.addEventListener("click", () => {
  showAllMonths = !showAllMonths;
  toggleAllMonthsBtn.classList.toggle("active", showAllMonths);
  filterMonthInput.disabled = showAllMonths;
  render();
});

filterCategorySelect.addEventListener("change", render);
filterPaymentSelect.addEventListener("change", render);
filterSearchInput.addEventListener("input", render);
exportExcelBtn.addEventListener("click", exportExcel);
exportCsvBtn.addEventListener("click", exportCsv);
downloadTemplateBtn.addEventListener("click", downloadExcelTemplate);
uploadExcelBtn.addEventListener("click", () => excelFileInput.click());
excelFileInput.addEventListener("change", handleExcelUpload);

async function initApp() {
  dateInput.value = todayISO();
  render();

  if (!supabaseClient) {
    setSyncStatus("error", "Supabase Offline");
    showDbAlert("Could not load Supabase JS library. Check your internet connection.");
    return;
  }

  const { data } = await supabaseClient.auth.getSession();
  currentUser = data?.session?.user || null;
  updateAuthUI();

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "INITIAL_SESSION") return;
    currentUser = session?.user || null;
    updateAuthUI();
    fetchExpensesFromSupabase();
  });

  await fetchExpensesFromSupabase();
}

initApp();
