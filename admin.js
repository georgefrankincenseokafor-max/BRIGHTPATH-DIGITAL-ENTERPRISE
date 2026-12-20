"use strict";

document.addEventListener("DOMContentLoaded", function () {
  const login = document.querySelector("#admin-login");
  const dashboard = document.querySelector("#admin-dashboard");
  const form = document.querySelector("#admin-login-form");
  const status = document.querySelector("#admin-login-status");
  const logout = document.querySelector("#admin-logout");
  const panels = document.querySelector(".admin-panels");
  const heading = document.querySelector(".admin-main-header h1");

  async function api(path, options) {
    const response = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, options));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request could not be completed");
    return data;
  }

  function escapeHtml(value) {
    const element = document.createElement("div");
    element.textContent = String(value);
    return element.innerHTML;
  }

  async function showDashboard() {
    const user = await api("/api/me");
    if (!["super_administrator", "administrator", "project_manager", "customer_support", "finance_manager"].includes(user.role)) {
      throw new Error("This account does not have administrator access");
    }
    login.hidden = true;
    dashboard.hidden = false;
    logout.hidden = false;
    document.querySelector("#admin-name").textContent = user.name;
    await loadOverview();
  }

  async function loadOverview() {
    heading.textContent = "Business overview";
    const data = await api("/api/admin/dashboard");
    document.querySelector("#metric-customers").textContent = data.customers;
    document.querySelector("#metric-services").textContent = data.services;
    document.querySelector("#metric-orders").textContent = data.orders;
    document.querySelector("#metric-pending").textContent = data.pendingOrders;
    document.querySelector("#metric-tickets").textContent = data.openTickets;
    panels.innerHTML =
      '<article><div class="panel-heading"><h2>Recent orders</h2></div><div id="admin-orders" class="admin-list">' +
      (data.recentOrders.length ? data.recentOrders.map(item =>
        '<div class="admin-record"><div><strong>Order #' + item.id + '</strong><span>' + escapeHtml(item.customer_name) + '</span></div><b>' + escapeHtml(item.status) + '</b></div>'
      ).join("") : '<p class="muted-status">No orders recorded.</p>') +
      '</div></article>' +
      '<article><div class="panel-heading"><h2>New customers</h2></div><div id="admin-customers" class="admin-list">' +
      (data.recentRegistrations.length ? data.recentRegistrations.map(item =>
        '<div class="admin-record"><div><strong>' + escapeHtml(item.name) + '</strong><span>' + escapeHtml(item.email) + '</span></div></div>'
      ).join("") : '<p class="muted-status">No customers registered.</p>') +
      '</div></article>';
  }

  async function loadOrders() {
    heading.textContent = "Orders";
    const data = await api("/api/admin/orders");
    panels.innerHTML = '<article class="admin-full-panel"><div class="panel-heading"><h2>All service requests</h2></div><div class="admin-list">' +
      (data.length ? data.map(order =>
        '<div class="admin-management-row"><div><strong>Order #' + order.id + '</strong><span>' + escapeHtml(order.customer_name) + ' - ' + escapeHtml(order.customer_email) + '</span><p>' + escapeHtml(order.details) + '</p></div>' +
        '<select class="admin-status-select" data-order-id="' + order.id + '">' +
        ["Request received","Awaiting review","Quotation sent","Payment pending","Payment confirmed","Project in progress","Under review","Revision requested","Completed","Cancelled"].map(value =>
          '<option' + (value === order.status ? ' selected' : '') + '>' + escapeHtml(value) + '</option>'
        ).join("") + '</select></div>'
      ).join("") : '<p class="muted-status">No orders recorded.</p>') + '</div></article>';
    panels.querySelectorAll(".admin-status-select").forEach(function (select) {
      select.addEventListener("change", async function () {
        try {
          await api("/api/admin/orders/status", { method: "POST", body: JSON.stringify({ id: Number(select.dataset.orderId), status: select.value }) });
        } catch (error) {
          window.alert(error.message);
        }
      });
    });
  }

  async function loadCustomers() {
    heading.textContent = "Customers";
    const data = await api("/api/admin/customers");
    panels.innerHTML = '<article class="admin-full-panel"><div class="panel-heading"><h2>Registered accounts</h2></div><div class="admin-list">' +
      (data.length ? data.map(customer =>
        '<div class="admin-record"><div><strong>' + escapeHtml(customer.name) + '</strong><span>' + escapeHtml(customer.email) + '</span></div><b>' + escapeHtml(customer.role) + '</b></div>'
      ).join("") : '<p class="muted-status">No accounts recorded.</p>') + '</div></article>';
  }

  async function loadTickets() {
    heading.textContent = "Support";
    const data = await api("/api/admin/tickets");
    panels.innerHTML = '<article class="admin-full-panel"><div class="panel-heading"><h2>Support tickets</h2></div><div class="admin-list">' +
      (data.length ? data.map(ticket =>
        '<div class="admin-management-row"><div><strong>' + escapeHtml(ticket.subject) + '</strong><span>' + escapeHtml(ticket.name) + ' - ' + escapeHtml(ticket.email) + '</span><p>' + escapeHtml(ticket.message) + '</p></div>' +
        '<select class="admin-ticket-select" data-ticket-id="' + ticket.id + '">' +
        ["Open","In progress","Resolved","Closed"].map(value =>
          '<option' + (value === ticket.status ? ' selected' : '') + '>' + escapeHtml(value) + '</option>'
        ).join("") + '</select></div>'
      ).join("") : '<p class="muted-status">No support tickets recorded.</p>') + '</div></article>';
    panels.querySelectorAll(".admin-ticket-select").forEach(function (select) {
      select.addEventListener("change", async function () {
        try {
          await api("/api/admin/tickets/status", { method: "POST", body: JSON.stringify({ id: Number(select.dataset.ticketId), status: select.value }) });
        } catch (error) {
          window.alert(error.message);
        }
      });
    });
  }

  async function loadActivity() {
    heading.textContent = "Activity";
    const data = await api("/api/admin/activity");
    panels.innerHTML = '<article class="admin-full-panel"><div class="panel-heading"><h2>Security and administration log</h2></div><div class="admin-list">' +
      (data.length ? data.map(item =>
        '<div class="admin-record"><div><strong>' + escapeHtml(item.action) + '</strong><span>' + escapeHtml(item.details || "") + '</span></div><time>' + escapeHtml(item.created_at) + '</time></div>'
      ).join("") : '<p class="muted-status">No activity recorded.</p>') + '</div></article>';
  }

  async function loadServices() {
    heading.textContent = "Services";
    const data = await api("/api/admin/services");
    panels.innerHTML =
      '<article class="admin-full-panel"><div class="panel-heading"><h2>Add a service</h2></div><form id="admin-add-service" class="admin-service-form"><div><label>Name</label><input name="name" required maxlength="120"></div><div><label>Description</label><textarea name="description" rows="3" maxlength="1000"></textarea></div><button class="btn primary" type="submit">Add service</button><p class="portal-status" role="status"></p></form></article>' +
      '<article class="admin-full-panel"><div class="panel-heading"><h2>Service management</h2></div><div class="admin-list">' +
      (data.length ? data.map(service =>
        '<form class="admin-service-row" data-service-id="' + service.id + '"><div><label>Name</label><input name="name" required maxlength="120" value="' + escapeHtml(service.name) + '"></div><div><label>Description</label><textarea name="description" rows="2" maxlength="1000">' + escapeHtml(service.description) + '</textarea></div><label class="admin-availability"><input type="checkbox" name="available"' + (service.available ? ' checked' : '') + '> Available</label><button class="btn primary" type="submit">Save</button><button class="admin-delete-service" type="button">Delete</button><p class="portal-status" role="status"></p></form>'
      ).join("") : '<p class="muted-status">No services configured.</p>') + '</div></article>';

    document.querySelector("#admin-add-service").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const statusElement = form.querySelector(".portal-status");
      try {
        await api("/api/admin/services", { method: "POST", body: JSON.stringify({ name: form.elements.name.value, description: form.elements.description.value }) });
        statusElement.textContent = "Service added.";
        statusElement.className = "portal-status status-success";
        await loadServices();
      } catch (error) {
        statusElement.textContent = error.message;
        statusElement.className = "portal-status status-error";
      }
    });

    panels.querySelectorAll(".admin-service-row").forEach(function (form) {
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const statusElement = form.querySelector(".portal-status");
        try {
          await api("/api/admin/services", {
            method: "PUT",
            body: JSON.stringify({
              id: Number(form.dataset.serviceId),
              name: form.elements.name.value,
              description: form.elements.description.value,
              available: form.elements.available.checked
            })
          });
          statusElement.textContent = "Changes saved.";
          statusElement.className = "portal-status status-success";
        } catch (error) {
          statusElement.textContent = error.message;
          statusElement.className = "portal-status status-error";
        }
      });
      form.querySelector(".admin-delete-service").addEventListener("click", async function () {
        if (!window.confirm("Delete this service? Existing requests will prevent deletion.")) return;
        const statusElement = form.querySelector(".portal-status");
        try {
          await api("/api/admin/services", { method: "DELETE", body: JSON.stringify({ id: Number(form.dataset.serviceId) }) });
          statusElement.textContent = "Service deleted.";
          statusElement.className = "portal-status status-success";
          await loadServices();
        } catch (error) {
          statusElement.textContent = error.message;
          statusElement.className = "portal-status status-error";
        }
      });
    });
  }

  async function loadBlog() {
    heading.textContent = "Blog";
    const posts = await api("/api/admin/blog/posts");
    panels.innerHTML =
      '<article class="admin-full-panel"><div class="panel-heading"><h2>Publish a story</h2></div><form id="admin-add-post" class="admin-service-form admin-blog-form"><div><label>Title</label><input name="title" required minlength="3" maxlength="160"></div><div><label>Slug</label><input name="slug" maxlength="160" placeholder="Optional - generated from title"></div><div><label>Category</label><input name="category" maxlength="80" value="Digital Insights"></div><div><label>Options</label><label class="admin-availability"><input type="checkbox" name="featured"> Featured story</label><label class="admin-availability"><input type="checkbox" name="published" checked> Published</label></div><div class="admin-blog-wide"><label>Excerpt</label><textarea name="excerpt" rows="2" required minlength="10" maxlength="300"></textarea></div><div class="admin-blog-wide"><label>Story body</label><textarea name="body" rows="8" required minlength="20"></textarea></div><button class="btn primary" type="submit">Publish story</button><p class="portal-status" role="status"></p></form></article>' +
      '<article class="admin-full-panel"><div class="panel-heading"><h2>Published and draft stories</h2></div><div class="admin-list">' +
      (posts.length ? posts.map(post =>
        '<form class="admin-management-row admin-blog-row" data-post-id="' + post.id + '"><div><strong>' + escapeHtml(post.title) + '</strong><span>' + escapeHtml(post.category || "Digital Insights") + ' - /' + escapeHtml(post.slug) + '</span><small>' + escapeHtml(post.author_name || "BrightPath") + ' - ' + escapeHtml(post.moderation_status || "Approved") + ' - ' + Number(post.views || 0) + ' views</small></div><label class="admin-availability"><input type="checkbox" name="published"' + (post.published ? ' checked' : '') + '> Published</label><button class="admin-edit-post" type="button">Edit</button><button class="admin-approve-post" type="button"' + (post.moderation_status === "Approved" ? ' disabled' : '') + '>Approve</button><button class="admin-reject-post" type="button"' + (post.moderation_status === "Rejected" ? ' disabled' : '') + '>Reject</button><button class="admin-delete-post" type="button">Delete</button><p class="portal-status" role="status"></p></form>'
      ).join("") : '<p class="muted-status">No blog posts recorded.</p>') + '</div></article>';

    document.querySelector("#admin-add-post").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const statusElement = form.querySelector(".portal-status");
      try {
        await api("/api/blog/posts", {
          method: "POST",
          body: JSON.stringify({
            title: form.elements.title.value,
            slug: form.elements.slug.value,
            excerpt: form.elements.excerpt.value,
            body: form.elements.body.value,
            category: form.elements.category.value,
            featured: form.elements.featured.checked,
            published: form.elements.published.checked
          })
        });
        statusElement.textContent = "Story published.";
        statusElement.className = "portal-status status-success";
        await loadBlog();
      } catch (error) {
        statusElement.textContent = error.message;
        statusElement.className = "portal-status status-error";
      }
    });

    panels.querySelectorAll(".admin-blog-row").forEach(function (form) {
      form.querySelector(".admin-edit-post").addEventListener("click", async function () {
        const id = Number(form.dataset.postId);
        const post = posts.find(function (item) { return item.id === id; });
        if (!post) return;
        const title = window.prompt("Post title", post.title);
        if (title === null) return;
        const excerpt = window.prompt("Short excerpt", post.excerpt);
        if (excerpt === null) return;
        const body = window.prompt("Post body", post.body);
        if (body === null) return;
        const slug = window.prompt("URL slug", post.slug);
        if (slug === null) return;
        const statusElement = form.querySelector(".portal-status");
        try {
          await api("/api/blog/posts", {
            method: "PUT",
            body: JSON.stringify({ id, title, slug, excerpt, body, category: post.category, featured: post.featured === 1, published: form.elements.published.checked })
          });
          statusElement.textContent = "Story updated.";
          statusElement.className = "portal-status status-success";
          await loadBlog();
        } catch (error) {
          statusElement.textContent = error.message;
          statusElement.className = "portal-status status-error";
        }
      });
      form.querySelector(".admin-delete-post").addEventListener("click", async function () {
        if (!window.confirm("Delete this blog post?")) return;
        const statusElement = form.querySelector(".portal-status");
        try {
          await api("/api/blog/posts", { method: "DELETE", body: JSON.stringify({ id: Number(form.dataset.postId) }) });
          await loadBlog();
        } catch (error) {
          statusElement.textContent = error.message;
          statusElement.className = "portal-status status-error";
        }
      });
      ["approve", "reject"].forEach(function (decisionName) {
        const button = form.querySelector(".admin-" + decisionName + "-post");
        if (!button) return;
        button.addEventListener("click", async function () {
          const statusElement = form.querySelector(".portal-status");
          const decision = decisionName === "approve" ? "Approved" : "Rejected";
          try {
            await api("/api/admin/blog/moderate", {
              method: "POST",
              body: JSON.stringify({ id: Number(form.dataset.postId), decision })
            });
            statusElement.textContent = decision === "Approved" ? "Story approved and published." : "Story rejected.";
            statusElement.className = "portal-status status-success";
            await loadBlog();
          } catch (error) {
            statusElement.textContent = error.message;
            statusElement.className = "portal-status status-error";
          }
        });
      });
      form.elements.published.addEventListener("change", async function () {
        const post = posts.find(function (item) { return item.id === Number(form.dataset.postId); });
        const statusElement = form.querySelector(".portal-status");
        try {
          await api("/api/blog/posts", {
            method: "PUT",
            body: JSON.stringify({ id: post.id, title: post.title, slug: post.slug, excerpt: post.excerpt, body: post.body, category: post.category, featured: post.featured === 1, published: form.elements.published.checked })
          });
          statusElement.textContent = form.elements.published.checked ? "Post published." : "Post moved to draft.";
          statusElement.className = "portal-status status-success";
        } catch (error) {
          statusElement.textContent = error.message;
          statusElement.className = "portal-status status-error";
        }
      });
    });
  }

  async function loadBackup() {
    heading.textContent = "Backups";
    panels.innerHTML = '<article class="admin-full-panel"><div class="panel-heading"><h2>Database backup</h2></div><div class="admin-backup"><p>Create a timestamped copy of the SQLite database.</p><button type="button" class="btn primary" id="create-backup">Create backup</button><p id="backup-status" class="portal-status" role="status"></p></div></article>';
    document.querySelector("#create-backup").addEventListener("click", async function () {
      const statusElement = document.querySelector("#backup-status");
      try {
        const result = await api("/api/admin/backup", { method: "POST", body: "{}" });
        statusElement.textContent = "Backup created: " + result.backup;
        statusElement.className = "portal-status status-success";
      } catch (error) {
        statusElement.textContent = error.message;
        statusElement.className = "portal-status status-error";
      }
    });
  }

  document.querySelectorAll(".admin-sidebar [data-section]").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".admin-sidebar [data-section]").forEach(function (item) { item.classList.remove("active"); });
      button.classList.add("active");
      const loaders = {
        overview: loadOverview,
        orders: loadOrders,
        customers: loadCustomers,
        tickets: loadTickets,
        activity: loadActivity,
        services: loadServices,
        blog: loadBlog,
        backup: loadBackup
      };
      loaders[button.dataset.section]().catch(function (error) {
        window.alert(error.message);
      });
    });
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      await api("/api/login", { method: "POST", body: JSON.stringify({ email: form.elements.email.value, password: form.elements.password.value }) });
      await showDashboard();
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message;
      status.className = "status-error";
    }
  });

  logout.addEventListener("click", async function () {
    await api("/api/logout", { method: "POST", body: "{}" });
    window.location.reload();
  });

  api("/api/me").then(function () { showDashboard().catch(function () {}); }).catch(function () {});
});
