const app = document.querySelector("#app");
const storedUsername = sessionStorage.getItem("vynaro-username") || "";
const storedPassword = sessionStorage.getItem("vynaro-password") || "";
let loginUsername = storedUsername;
let loginPassword = storedPassword;
let properties = [];
let leads = [];
let amenities = [];
let agents = [];
let editingId = null;
let editingAmenityId = null;
let editingAgentId = null;
let modalReturnFocus = null;
let modalKeydownHandler = null;
let currentUser = { role: "admin", name: "Admin", username: "" };

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
const imageUrl = (value) => value?.startsWith("http") ? value : value || "";
function getPriceFields(value = "") {
    const match = String(value).match(/₹?\s*(\d+(?:\.\d+)?)\s*(K|Thousand|Lac|Lakhs?|Cr|Crores?)?/i);
    const unit = match?.[2]?.toLowerCase();
    return {
        amount: match?.[1] || "",
        unit: unit === "k" || unit === "thousand" ? "thousand" : unit?.startsWith("lac") || unit?.startsWith("lakh") ? "lakhs" : "cr",
    };
}
const bhkOptions = ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "5 BHK"];
const listingTypeOptions = ["Under Construction", "Ready to Move In"];
const collectionOptions = ["property", "commercial", "luxury"];
const furnishingOptions = ["Unfurnished", "Semi-furnished", "Furnished", "Fully furnished", "Bare shell"];
const showPasswordIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path><circle cx="12" cy="12" r="2.5"></circle></svg>`;
const hidePasswordIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m3 3 18 18"></path><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16.5 16.5 0 0 1-3.1 3.6M6.2 6.2C3.9 7.7 2.5 12 2.5 12s3.5 6 9.5 6c1 0 1.9-.2 2.7-.5"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>`;

function getLegacyDetails(property) {
    const parts = String(property?.meta || "").split("·").map((part) => part.trim());
    return { bhk: property?.bhk || parts.find((part) => /BHK/i.test(part)) || "", area: property?.area || parts.find((part) => /sq\.?\s*ft/i.test(part))?.replace(/\s*sq\.?\s*ft\.?/i, "") || "", furnishing: property?.furnishing || parts.find((part) => furnishingOptions.includes(part)) || "" };
}

function togglePasswordVisibility(input, button) {
    const showPassword = input.type === "password";
    input.type = showPassword ? "text" : "password";
    button.setAttribute("aria-label", `${showPassword ? "Hide" : "Show"} password`);
    button.setAttribute("aria-pressed", String(showPassword));
    button.title = `${showPassword ? "Hide" : "Show"} password`;
    button.innerHTML = showPassword ? hidePasswordIcon : showPasswordIcon;
}

function renderLogin(error = "") {
    app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-card">
        <p class="kicker">Vynaro Prime / Secure login</p>
        <h1>Manage the collection.</h1>
        <p class="muted">Sign in to manage property listings and amenities.</p>
        <form id="login-form" class="stack-form">
          <label for="username">Username<input id="username" name="username" type="text" autocomplete="username" required autofocus /></label>
          <div class="login-key-field"><label for="password">Password</label><div class="password-field"><input id="password" name="password" type="password" autocomplete="current-password" required /><button id="toggle-login-key" class="password-toggle" type="button" aria-label="Show password" aria-pressed="false" aria-controls="password" title="Show password"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path><circle cx="12" cy="12" r="2.5"></circle></svg></button></div></div>
          <button class="primary-button" type="submit">Open dashboard <span>↗</span></button>
          ${error ? `<p class="form-error" role="alert" aria-live="polite">${escapeHtml(error)}</p>` : ""}
        </form>
      </section>
    </main>`;
    const usernameInput = document.querySelector("#username");
    const loginPasswordInput = document.querySelector("#password");
    usernameInput.value = loginUsername;
    const toggleLoginKey = document.querySelector("#toggle-login-key");
    toggleLoginKey.addEventListener("click", () => togglePasswordVisibility(loginPasswordInput, toggleLoginKey));
    document.querySelector("#login-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        loginUsername = usernameInput.value.trim();
        loginPassword = loginPasswordInput.value;
        sessionStorage.setItem("vynaro-username", loginUsername);
        sessionStorage.setItem("vynaro-password", loginPassword);
        const submitButton = event.currentTarget.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        submitButton.setAttribute("aria-busy", "true");
        submitButton.textContent = "Signing in…";
        await loadDashboard();
    });
}

function renderLoading() {
    app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-card">
        <p class="kicker">Vynaro Prime / Secure login</p>
        <h1>Loading your dashboard.</h1>
        <p class="muted" role="status" aria-live="polite">Please wait while we verify your login.</p>
      </section>
    </main>`;
}

async function api(path, options = {}) {
    const response = await fetch(path, {
        ...options,
        headers: {
            "x-username": loginUsername,
            "x-password": loginPassword,
            ...(options.headers || {}),
        },
    });
    const body = await response.text();
    let data = {};
    try {
        data = body ? JSON.parse(body) : {};
    } catch {
        data = {};
    }
    if (!response.ok) {
        const error = new Error(data.error || `Request failed (${response.status}).`);
        if (response.status === 401) {
            sessionStorage.removeItem("vynaro-username");
            sessionStorage.removeItem("vynaro-password");
            loginUsername = "";
            loginPassword = "";
        }
        throw error;
    }
    return data;
}

function setActiveSidebar(activeId) {
    document.querySelectorAll(".category-tab").forEach((item) => {
        const active = item.id === activeId || item.dataset.category === activeId;
        item.classList.toggle("active", active);
        if (active) item.setAttribute("aria-current", "page");
        else item.removeAttribute("aria-current");
    });
}

function renderDashboard(initialCategory = "all") {
    const categories = ["all", ...collectionOptions];
    const isAdmin = currentUser.role === "admin";
    app.innerHTML = `
    <main class="admin-shell">
      <header class="admin-header">
        <div><p class="kicker">Vynaro Prime / ${isAdmin ? "Admin" : "Project Manager"}</p><h1>Property collection</h1></div>
        <div class="header-actions"><span class="user-identity">Signed in as <strong>${escapeHtml(currentUser.username)}</strong></span><button class="ghost-button" id="new-property">+ Add listing</button><button class="text-button" id="logout">Log out</button></div>
      </header>
      <section class="admin-layout">
        <aside class="admin-sidebar">
          <p class="sidebar-label">Collections</p>
          <nav id="category-tabs" aria-label="Collections">${categories.map((category) => `<button class="category-tab ${category === initialCategory ? "active" : ""}" data-category="${category}"${category === initialCategory ? ' aria-current="page"' : ""}>${category === "all" ? "All listings" : category[0].toUpperCase() + category.slice(1)}</button>`).join("")}<button class="category-tab" id="amenities-tab">Amenities</button>${isAdmin ? `<button class="category-tab" id="leads-tab">Advisor leads <span>${leads.length}</span></button><button class="category-tab" id="agents-tab">Project Managers <span>${agents.length}</span></button>` : ""}</nav>
          <div class="sidebar-note"><strong>${properties.length}</strong><span>${isAdmin ? "total listings" : "your listings"}</span></div>
        </aside>
        <section class="listing-area">
          <div class="listing-toolbar"><div><p class="kicker">Live inventory</p><h2 id="listing-title">All listings</h2></div><div class="listing-filters">${isAdmin ? `<label>Posted by<select id="creator-filter"><option value="all">Everyone</option><option value="admin">Admin</option>${agents.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)}${agent.managed ? "" : " (legacy)"}</option>`).join("")}</select></label>` : ""}<input id="listing-search" aria-label="Search listings by name or location" placeholder="Search by name or location" /></div></div>
          <div id="listing-grid" class="admin-grid"></div>
        </section>
      </section>
      <div id="modal-root"></div>
    </main>`;

    let activeCategory = initialCategory;
    const drawListings = () => {
        const query = document.querySelector("#listing-search").value.toLowerCase();
        const creatorId = isAdmin ? document.querySelector("#creator-filter").value : "all";
        const filtered = properties.filter((property) =>
            (activeCategory === "all" || property.category === activeCategory)
            && (creatorId === "all" || property.postedById === creatorId)
            && `${property.name} ${property.location}`.toLowerCase().includes(query));
        const categoryLabel = activeCategory === "all" ? "" : `${activeCategory[0].toUpperCase()}${activeCategory.slice(1)}`;
        document.querySelector("#listing-title").textContent = activeCategory === "all" ? "All listings" : `${categoryLabel} listings`;
        document.querySelector("#listing-grid").innerHTML = filtered.length ? filtered.map(renderPropertyCard).join("") : `<div class="empty-state"><strong>No listings found</strong><span>Add a property or change your filter.</span></div>`;
        document.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => openForm(properties.find((item) => item._id === button.dataset.edit))));
        if (isAdmin) {
            document.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => deleteProperty(button.dataset.delete)));
        }
    };

    document.querySelectorAll(".category-tab[data-category]").forEach((button) => button.addEventListener("click", () => {
        if (window.location.hash === "#leads") window.history.replaceState(null, "", window.location.pathname);
        renderDashboard(button.dataset.category || "all");
    }));
    document.querySelector("#amenities-tab").addEventListener("click", () => {
        if (window.location.hash === "#leads") window.history.replaceState(null, "", window.location.pathname);
        setActiveSidebar("amenities-tab");
        renderAmenities();
    });
    document.querySelector("#listing-search").addEventListener("input", drawListings);
    document.querySelector("#creator-filter")?.addEventListener("change", drawListings);
    document.querySelector("#new-property").addEventListener("click", () => openForm());
    document.querySelector("#leads-tab")?.addEventListener("click", () => { window.location.hash = "leads"; renderLeads(); });
    document.querySelector("#agents-tab")?.addEventListener("click", renderAgents);
    document.querySelector("#logout").addEventListener("click", () => {
        sessionStorage.removeItem("vynaro-username");
        sessionStorage.removeItem("vynaro-password");
        loginUsername = "";
        loginPassword = "";
        renderLogin();
    });
    drawListings();
    if (isAdmin && window.location.hash === "#leads") renderLeads();
}

function renderAmenities() {
    const isAdmin = currentUser.role === "admin";
    const listingArea = document.querySelector(".listing-area");
    listingArea.innerHTML = `
      <div class="listing-toolbar"><div><p class="kicker">Property features</p><h2>Amenities</h2></div></div>
      <form id="amenity-form" class="amenity-create-form">
        <label for="amenity-name">Add an amenity</label>
        <div class="amenity-create-row"><input id="amenity-name" name="name" placeholder="e.g. Covered parking" required /><button class="primary-button" type="submit">Add amenity</button></div>
        <p id="amenity-error" class="form-error" role="alert" aria-live="polite"></p>
      </form>
      <div class="amenity-list">${amenities.length ? amenities.map((amenity) => `
        <article class="amenity-row">
          ${isAdmin && editingAmenityId === amenity._id
        ? `<form class="amenity-edit-form" data-amenity-id="${amenity._id}"><input name="name" aria-label="Amenity name" value="${escapeHtml(amenity.name)}" required /><button class="property-action-button" type="submit">Save</button><button class="property-action-button" type="button" data-cancel-amenity>Cancel</button></form>`
        : `<strong>${escapeHtml(amenity.name)}</strong>${isAdmin ? `<div class="property-actions"><button type="button" data-edit-amenity="${amenity._id}" aria-label="Edit amenity: ${escapeHtml(amenity.name)}">Edit</button><button type="button" data-delete-amenity="${amenity._id}" class="danger" aria-label="Delete amenity: ${escapeHtml(amenity.name)}">Delete</button></div>` : ""}`}
        </article>`).join("") : `<div class="empty-state"><strong>No amenities yet</strong><span>Add amenity names here to make them available on property listings.</span></div>`}</div>`;

    document.querySelector("#amenity-form").addEventListener("submit", saveAmenity);
    document.querySelectorAll(".amenity-edit-form").forEach((form) => form.addEventListener("submit", saveAmenity));
    document.querySelectorAll("[data-edit-amenity]").forEach((button) => button.addEventListener("click", () => {
        editingAmenityId = button.dataset.editAmenity;
        renderAmenities();
    }));
    document.querySelectorAll("[data-cancel-amenity]").forEach((button) => button.addEventListener("click", () => {
        editingAmenityId = null;
        renderAmenities();
    }));
    document.querySelectorAll("[data-delete-amenity]").forEach((button) => button.addEventListener("click", () => deleteAmenity(button.dataset.deleteAmenity)));
}

async function saveAmenity(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const id = form.dataset.amenityId;
    const name = String(new FormData(form).get("name") || "").trim();
    try {
        await api(id ? `/api/amenities/${id}` : "/api/amenities", {
            method: id ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name }),
        });
        editingAmenityId = null;
        amenities = await api("/api/amenities");
        renderAmenities();
    } catch (error) {
        document.querySelector("#amenity-error").textContent = error.message;
    }
}

async function deleteAmenity(id) {
    if (!window.confirm("Delete this amenity from the available property options? Existing listings will keep their saved name.")) return;
    try {
        await api(`/api/amenities/${id}`, { method: "DELETE" });
        amenities = await api("/api/amenities");
        renderAmenities();
    } catch (error) {
        window.alert(error.message);
    }
}

function renderLeads() {
    setActiveSidebar("leads-tab");
    const listingArea = document.querySelector(".listing-area");
    listingArea.innerHTML = `<div class="listing-toolbar"><div><p class="kicker">Private client advisory</p><h2>Advisor leads</h2></div><div class="header-actions"><button class="ghost-button" id="export-leads" ${leads.length ? "" : "disabled"}>Export CSV</button><button class="ghost-button" id="back-to-listings">Back to listings</button></div></div><div class="leads-list">${leads.length ? leads.map((lead) => {
        const date = formatLocalDate(lead.createdAt);
        return `<article class="lead-card"><div><strong>${escapeHtml(lead.name)}</strong></div><a href="tel:${escapeHtml(lead.phone)}">${escapeHtml(lead.phone)}</a><p>${escapeHtml(lead.propertyName || "General enquiry")} · ${escapeHtml(lead.source || "advisor-popup")}</p><time${date ? ` datetime="${escapeHtml(lead.createdAt)}"` : ""}>${date || "Date unavailable"}</time></article>`;
    }).join("") : `<div class="empty-state"><strong>No advisor leads yet</strong><span>New callback requests will appear here.</span></div>`}</div>`;
    document.querySelector("#export-leads").addEventListener("click", exportLeadsCsv);
    document.querySelector("#back-to-listings").addEventListener("click", () => { window.history.replaceState(null, "", window.location.pathname); renderDashboard(); });
}

function formatLocalDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function csvCell(value) {
    const text = String(value ?? "");
    const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
}

function exportLeadsCsv() {
    const columns = ["Name", "Phone", "Property", "Source", "Status", "Date"];
    const rows = leads.map((lead) => {
        return [
            lead.name,
            lead.phone,
            lead.propertyName,
            lead.source,
            lead.status,
            formatLocalDate(lead.createdAt),
        ];
    });
    const csv = `\uFEFF${[columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `vynaro-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderPropertyCard(property) {
    const image = imageUrl(property.images?.[0]);
    const propertyName = escapeHtml(property.name);
    const propertyId = escapeHtml(property._id);
    const categoryLabel = property.category ? `${property.category[0].toUpperCase()}${property.category.slice(1)}` : "";
    return `<article class="admin-property-card"><div class="admin-property-image">${image ? `<img src="${escapeHtml(image)}" alt="${propertyName}" />` : `<span>No image</span>`}<span class="status-pill">${escapeHtml(categoryLabel)}</span></div><div class="admin-property-body"><div class="property-topline"><strong>${escapeHtml(property.price)}</strong><span>${property.published ? "Published" : "Draft"}</span></div><h3>${propertyName}</h3><p>${escapeHtml(property.location)} · ${escapeHtml(property.meta)}</p>${currentUser.role === "admin" ? `<p class="property-poster">Posted by ${escapeHtml(property.postedBy || "Admin")}</p>` : ""}<div class="property-actions"><button data-edit="${propertyId}" aria-label="Edit property: ${propertyName}">Edit</button>${currentUser.role === "admin" ? `<button data-delete="${propertyId}" class="danger" aria-label="Delete property: ${propertyName}">Delete</button>` : ""}</div></div></article>`;
}

function renderAgents() {
    const listingArea = document.querySelector(".listing-area");
    setActiveSidebar("agents-tab");
    listingArea.innerHTML = `
      <div class="listing-toolbar"><div><p class="kicker">Access management</p><h2>Project Managers</h2></div></div>
      <form id="agent-form" class="agent-create-form">
        <h3 id="agent-form-title">Add a Project Manager</h3>
        <input name="id" type="hidden" />
        <div class="agent-form-grid">
          <label>Project Manager name<input name="name" maxlength="100" required /></label>
          <label>Username<input name="username" maxlength="80" autocomplete="off" required /></label>
          <label>Password<div class="password-field manager-password-field"><input id="project-manager-password" name="password" type="password" minlength="6" maxlength="256" autocomplete="new-password" required /><button id="toggle-project-manager-password" class="password-toggle" type="button" aria-label="Show password" aria-pressed="false" aria-controls="project-manager-password" title="Show password">${showPasswordIcon}</button></div></label>
        </div>
        <p class="muted">Passwords are encrypted in the database. When editing, the current password is shown; leave it unchanged to keep it.</p>
        <div class="agent-form-actions"><button class="primary-button" type="submit" id="save-agent">Create Project Manager</button><button class="ghost-button" type="button" id="cancel-agent-edit" hidden>Cancel edit</button></div>
        <p id="agent-error" class="form-error" role="alert" aria-live="polite"></p>
      </form>
      <div class="agent-list">${agents.length ? agents.map((agent) => `
        <article class="agent-row">
          <div>
            <strong>${escapeHtml(agent.username)}</strong>
            <small>Project Manager: ${escapeHtml(agent.name)}</small>
          </div>
          ${agent.managed
        ? `<div class="agent-row-actions">
              <button type="button" class="property-action-button" data-edit-agent="${escapeHtml(agent.id)}">${agent.keyUnavailable ? "Reset password" : "Edit"}</button>
              <button type="button" class="property-action-button danger" data-delete-agent="${escapeHtml(agent.id)}">Delete</button>
            </div>`
        : `<div class="agent-row-actions"><button type="button" class="property-action-button" data-import-agent="${escapeHtml(agent.id)}">Import to database</button></div>`}
        </article>`).join("") : `<div class="empty-state"><strong>No Project Managers added</strong><span>Create a Project Manager account to give them a separate login.</span></div>`}</div>`;

    const form = document.querySelector("#agent-form");
    form.addEventListener("submit", saveAgent);
    const projectManagerPassword = form.elements.password;
    const toggleProjectManagerPassword = document.querySelector("#toggle-project-manager-password");
    toggleProjectManagerPassword.addEventListener("click", () => {
        togglePasswordVisibility(projectManagerPassword, toggleProjectManagerPassword);
    });
    document.querySelector("#cancel-agent-edit").addEventListener("click", () => {
        editingAgentId = null;
        renderAgents();
    });
    document.querySelectorAll("[data-edit-agent]").forEach((button) => button.addEventListener("click", () => {
        fillAgentForm(agents.find((agent) => agent.id === button.dataset.editAgent));
    }));
    document.querySelectorAll("[data-import-agent]").forEach((button) => button.addEventListener("click", () => {
        fillAgentForm(agents.find((agent) => agent.id === button.dataset.importAgent));
    }));
    document.querySelectorAll("[data-delete-agent]").forEach((button) => button.addEventListener("click", () => {
        deleteProjectManager(button.dataset.deleteAgent);
    }));
}

function fillAgentForm(agent) {
    const form = document.querySelector("#agent-form");
    editingAgentId = agent.managed ? agent.id : null;
    form.elements.id.value = agent.id;
    form.elements.id.disabled = Boolean(agent.managed);
    form.elements.name.value = agent.name;
    form.elements.username.value = agent.username;
    form.elements.password.value = agent.password || "";
    form.elements.password.required = !agent.managed || agent.keyUnavailable;
    document.querySelector("#agent-form-title").textContent = agent.keyUnavailable
        ? "Reset Project Manager password"
        : agent.managed ? "Edit Project Manager" : "Import Project Manager";
    document.querySelector("#save-agent").textContent = agent.keyUnavailable
        ? "Save new password"
        : agent.managed ? "Save changes" : "Import Project Manager";
    document.querySelector("#cancel-agent-edit").hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deleteProjectManager(id) {
    const projectManager = agents.find((agent) => agent.id === id);
    if (!window.confirm(`Permanently delete ${projectManager?.name || "this Project Manager"}?`)) return;
    try {
        await api(`/api/agents/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (editingAgentId === id) editingAgentId = null;
        agents = await api("/api/agents");
        renderAgents();
    } catch (error) {
        window.alert(error.message);
    }
}

async function saveAgent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
        await api(editingAgentId ? `/api/agents/${encodeURIComponent(editingAgentId)}` : "/api/agents", {
            method: editingAgentId ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                id: values.get("id"),
                name: values.get("name"),
                username: values.get("username"),
                password: values.get("password"),
            }),
        });
        editingAgentId = null;
        agents = await api("/api/agents");
        renderAgents();
    } catch (error) {
        document.querySelector("#agent-error").textContent = error.message;
    }
}

function openForm(property = null) {
    modalReturnFocus = document.activeElement;
    editingId = property?._id || null;
    const priceFields = getPriceFields(property?.price);
    const category = ["buy", "projects"].includes(property?.category) ? "property" : collectionOptions.includes(property?.category) ? property.category : "property";
    const existingType = property?.type === "Ready to Move" ? "Ready to Move In" : property?.type;
    const listingType = listingTypeOptions.includes(existingType)
        ? existingType
        : existingType === "Under Construction" ? "Under Construction" : "Ready to Move In";
    const propertyAmenities = [...new Set([...amenities.map((amenity) => amenity.name), ...(property?.amenities || [])])];
    const modalRoot = document.querySelector("#modal-root");
    modalRoot.innerHTML = `<div class="modal-backdrop"><section class="form-modal"><div class="modal-heading"><div><p class="kicker">${property ? "Edit listing" : "New listing"}</p><h2>${property ? escapeHtml(property.name) : "Add a property"}</h2></div><button id="close-modal" class="close-button">×</button></div><form id="property-form" class="property-form" enctype="multipart/form-data"><div class="form-grid"><label>Collection<select id="property-category-select" name="category" required>${collectionOptions.map((item) => `<option value="${item}" ${category === item ? "selected" : ""}>${item[0].toUpperCase() + item.slice(1)}</option>`).join("")}</select></label><label>Listing type<select id="listing-type-select" name="type" required>${listingTypeOptions.map((item) => `<option value="${item}" ${listingType === item ? "selected" : ""}>${item}</option>`).join("")}</select></label><label>Property name<input name="name" value="${escapeHtml(property?.name || "")}" required /></label><label>Location<input name="location" value="${escapeHtml(property?.location || "")}" required /></label><div class="price-field"><span class="field-label">Price (₹)</span><div class="price-input-row"><input name="price" type="number" min="0" step="any" value="${escapeHtml(priceFields.amount)}" placeholder="50" required /><select name="priceUnit" required><option value="thousand" ${priceFields.unit === "thousand" ? "selected" : ""}>K</option><option value="lakhs" ${priceFields.unit === "lakhs" ? "selected" : ""}>Lac</option><option value="cr" ${priceFields.unit === "cr" ? "selected" : ""}>Cr</option></select></div></div><div id="possession-field" class="conditional-field"><label>Possession year<select name="possessionYear"><option value="">Select year</option>${Array.from({ length: 11 }, (_, index) => new Date().getFullYear() + index).map((year) => `<option value="${year}" ${Number(property?.possessionYear) === year ? "selected" : ""}>${year}</option>`).join("")}</select></label></div><label>Listing details<input name="meta" value="${escapeHtml(property?.meta || "")}" placeholder="3 BHK · 1,080 sq.ft. · Semi-furnished" required /></label></div><label>Description<textarea name="description" rows="3" placeholder="Optional short description">${escapeHtml(property?.description || "")}</textarea></label><div class="amenity-picker"><span class="field-label">Amenities</span>${propertyAmenities.length ? `<div class="amenity-options">${propertyAmenities.map((amenity) => `<label class="amenity-option"><input type="checkbox" name="amenities" value="${escapeHtml(amenity)}" ${(property?.amenities || []).includes(amenity) ? "checked" : ""} />${escapeHtml(amenity)}</label>`).join("")}</div>` : `<p class="muted">No amenities available yet. Add them from the Amenities collection.</p>`}</div><label>Property images<input name="images" type="file" accept="image/*" multiple /><small>Images are compressed automatically; 3.5 MB total upload limit.</small></label>${property?.images?.length ? `<div class="existing-images">${property.images.map((image) => `<img src="${escapeHtml(imageUrl(image))}" alt="" />`).join("")}</div><input type="hidden" name="existingImages" value='${escapeHtml(JSON.stringify(property.images))}' />` : ""}<div class="form-options"><label class="check-label"><input name="featured" type="checkbox" ${property?.featured ? "checked" : ""} /> Featured listing</label><label class="check-label"><input name="published" type="checkbox" ${property?.published !== false ? "checked" : ""} /> Published</label></div><div class="modal-actions"><button type="button" class="ghost-button" id="cancel-modal">Cancel</button><button class="primary-button" type="submit">${property ? "Save changes" : "Publish listing"} <span>↗</span></button></div><p id="form-error" class="form-error"></p></form></section></div>`;
    const dialog = modalRoot.querySelector(".form-modal");
    const dialogTitle = dialog.querySelector("h2");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialogTitle.id = "property-modal-title";
    dialog.setAttribute("aria-labelledby", dialogTitle.id);
    const closeButton = dialog.querySelector("#close-modal");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close property form");
    dialog.querySelector('input[name="price"]').setAttribute("aria-label", "Price amount");
    dialog.querySelector('select[name="priceUnit"]').setAttribute("aria-label", "Price unit");
    const amenityPicker = dialog.querySelector(".amenity-picker");
    amenityPicker.setAttribute("role", "group");
    amenityPicker.setAttribute("aria-label", "Amenities");
    const formError = dialog.querySelector("#form-error");
    formError.setAttribute("role", "alert");
    formError.setAttribute("aria-live", "polite");
    const legacyDetails = getLegacyDetails(property);
    const detailsLabel = [...document.querySelectorAll("#property-form label")].find((label) => label.textContent.includes("Listing details"));
    if (detailsLabel) {
        detailsLabel.outerHTML = `<div class="structured-details">
          <label>Bedrooms / configuration<select name="bhk"><option value="">Select BHK</option>${bhkOptions.map((option) => `<option value="${option}" ${legacyDetails.bhk === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>
          <label>Built-up area (sq.ft.)<input name="area" inputmode="decimal" value="${escapeHtml(legacyDetails.area)}" placeholder="1080" /></label>
          <label>Furnishing<select name="furnishing"><option value="">Select furnishing</option>${furnishingOptions.map((option) => `<option value="${option}" ${legacyDetails.furnishing === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>
          <label>Parking<input name="parking" type="number" min="0" step="1" inputmode="numeric" value="${escapeHtml(property?.parking ?? "")}" placeholder="1" /></label>
          <label>Floor<input name="floor" type="number" min="0" step="1" inputmode="numeric" value="${escapeHtml(property?.floor ?? "")}" placeholder="2" /></label>
        </div>`;
    }
    const typeSelect = document.querySelector("#property-form select[name=type]");
    const possessionField = document.querySelector("#possession-field");
    const possessionSelect = possessionField.querySelector("select");
    possessionSelect.name = "possessionSelection";
    const updatePossessionField = () => {
        const underConstruction = typeSelect.value === "Under Construction";
        if (underConstruction) {
            possessionSelect.innerHTML = `<option value="">Select year</option>${Array.from({ length: 11 }, (_, index) => new Date().getFullYear() + index).map((year) => `<option value="${year}">${year}</option>`).join("")}`;
            possessionSelect.value = property?.possessionYear ? String(property.possessionYear) : "";
        } else {
            possessionSelect.innerHTML = `<option value="Ready to Move In">Ready to Move In</option>`;
            possessionSelect.value = property?.possession === "Ready to Move" ? "Ready to Move In" : property?.possession || "Ready to Move In";
        }
        possessionSelect.required = true;
    };
    typeSelect.addEventListener("change", updatePossessionField);
    updatePossessionField();
    document.querySelector("#close-modal").addEventListener("click", closeForm);
    document.querySelector("#cancel-modal").addEventListener("click", closeForm);
    document.querySelector("#property-form").addEventListener("submit", submitProperty);
    modalKeydownHandler = (event) => {
        if (event.key === "Escape") {
            event.preventDefault();
            closeForm();
            return;
        }
        if (event.key !== "Tab") return;
        const modal = document.querySelector(".form-modal");
        const focusable = [...modal.querySelectorAll('button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
            .filter((element) => element.getClientRects().length > 0);
        if (!focusable.length) {
            event.preventDefault();
            modal.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!modal.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };
    document.addEventListener("keydown", modalKeydownHandler);
    dialog.querySelector('select[name="category"]').focus();
}

function closeForm() {
    document.querySelector("#modal-root").innerHTML = "";
    if (modalKeydownHandler) document.removeEventListener("keydown", modalKeydownHandler);
    modalKeydownHandler = null;
    editingId = null;
    if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
    modalReturnFocus = null;
}

function compressImage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const objectUrl = URL.createObjectURL(file);
        image.onload = () => {
            URL.revokeObjectURL(objectUrl);
            const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
            canvas.toBlob((blob) => {
                if (!blob) return reject(new Error(`Could not process ${file.name}.`));
                resolve(new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" }));
            }, "image/jpeg", 0.78);
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error(`Could not read ${file.name}.`));
        };
        image.src = objectUrl;
    });
}

async function submitProperty(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    formData.set("featured", form.elements.featured.checked ? "true" : "false");
    formData.set("published", form.elements.published.checked ? "true" : "false");
    const endpoint = editingId ? `/api/properties/${editingId}` : "/api/properties";
    try {
        const selectedFiles = [...form.elements.images.files];
        formData.delete("images");
        const compressedFiles = await Promise.all(selectedFiles.map(compressImage));
        const totalBytes = compressedFiles.reduce((total, file) => total + file.size, 0);
        if (totalBytes > 3.5 * 1024 * 1024) {
            throw new Error("Please upload images totaling 3.5 MB or less.");
        }
        compressedFiles.forEach((file) => formData.append("images", file));
        await api(endpoint, { method: editingId ? "PUT" : "POST", body: formData });
        closeForm();
        await loadDashboard();
    } catch (error) {
        document.querySelector("#form-error").textContent = error.message;
    }
}

async function deleteProperty(id) {
    if (!window.confirm("Delete this listing and remove it from the admin collection?")) return;
    try {
        await api(`/api/properties/${id}`, { method: "DELETE" });
        await loadDashboard();
    } catch (error) {
        window.alert(error.message);
    }
}

async function loadDashboard() {
    try {
        currentUser = await api("/api/session");
        [properties, amenities] = await Promise.all([api("/api/properties"), api("/api/amenities")]);
        if (currentUser.role === "admin") {
            [leads, agents] = await Promise.all([api("/api/leads"), api("/api/agents")]);
        } else {
            leads = [];
            agents = [];
        }
        renderDashboard();
    } catch (error) {
        renderLogin(error.message);
    }
}

if (loginUsername && loginPassword) {
    renderLoading();
    loadDashboard();
} else {
    sessionStorage.removeItem("vynaro-admin-key");
    sessionStorage.removeItem("vynaro-account-type");
    renderLogin();
}
