"use strict";

document.addEventListener("DOMContentLoaded", function () {
  const loginForm = document.querySelector("#login-form");
  const registerForm = document.querySelector("#register-form");
  const auth = document.querySelector(".portal-auth");
  const dashboard = document.querySelector(".portal-dashboard");
  const logout = document.querySelector(".portal-logout");

  document.querySelectorAll(".portal-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".portal-tab").forEach(function (item) {
        item.classList.remove("active");
        item.setAttribute("aria-selected", "false");
      });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");
      loginForm.hidden = tab.dataset.tab !== "login";
      registerForm.hidden = tab.dataset.tab !== "register";
    });
  });

  async function api(path, options) {
    const response = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, options));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request could not be completed");
    return data;
  }

  function setStatus(form, message, success) {
    const status = form.querySelector(".portal-status");
    status.textContent = message;
    status.className = "portal-status " + (success ? "status-success" : "status-error");
  }

  async function loadSession() {
    try {
      const user = await api("/api/me");
      showDashboard(user);
    } catch {
      auth.hidden = false;
      dashboard.hidden = true;
    }
  }

  async function showDashboard(user) {
    auth.hidden = true;
    dashboard.hidden = false;
    logout.hidden = false;
    document.querySelector("#portal-name").textContent = "Welcome, " + user.name;
    document.querySelector("#portal-role").textContent = user.role.replaceAll("_", " ");
    await Promise.all([loadOrders(), loadNotifications(), loadMyBlogPosts(), loadProfile(), loadPortfolio()]);
    if ("EventSource" in window) {
      const events = new EventSource("/api/events");
      events.addEventListener("order", loadOrders);
      events.addEventListener("notification", loadNotifications);
      events.addEventListener("service", loadOrders);
    }
  }

  async function loadOrders() {
    const list = document.querySelector("#order-list");
    try {
      const orders = await api("/api/orders");
      list.innerHTML = orders.length
        ? orders.map(order => '<article class="portal-order-row"><div><strong>Request #' + order.id + '</strong><span>' + escapeHtml(order.details) + '</span></div><b>' + escapeHtml(order.status) + '</b></article>').join("")
        : '<p class="muted-status">No service requests have been submitted yet.</p>';
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadNotifications() {
    const list = document.querySelector("#notification-list");
    try {
      const notifications = await api("/api/notifications");
      list.innerHTML = notifications.length
        ? notifications.map(item => '<article class="portal-notification"><div><strong>' + escapeHtml(item.title) + '</strong><p>' + escapeHtml(item.body) + '</p></div><time>' + escapeHtml(item.created_at) + '</time></article>').join("")
        : '<p class="muted-status">No notifications yet.</p>';
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadMyBlogPosts() {
    const list = document.querySelector("#blog-mine-list");
    try {
      const posts = await api("/api/blog/mine");
      list.innerHTML = posts.length
        ? posts.map(post => '<article class="portal-order-row"><div><strong>' + escapeHtml(post.title) + '</strong><span>' + escapeHtml(post.category || "Community") + ' - /' + escapeHtml(post.slug) + '</span></div><b>' + escapeHtml(post.moderation_status || "Pending") + '</b></article>').join("")
        : '<p class="muted-status">You have not submitted a story yet.</p>';
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadProfile() {
    const form = document.querySelector("#profile-form");
    try {
      const profile = await api("/api/profile");
      ["name", "headline", "bio", "location", "skills"].forEach(function (field) {
        form.elements[field].value = profile[field] || "";
      });
      document.querySelector("#portal-role").textContent = profile.account_type || profile.role.replaceAll("_", " ");
    } catch (error) {
      setStatus(form, error.message, false);
    }
  }

  async function loadPortfolio() {
    const list = document.querySelector("#portfolio-list");
    try {
      const items = await api("/api/portfolio");
      list.innerHTML = items.length
        ? items.map(item => '<article class="portfolio-item"><div><strong>' + escapeHtml(item.title) + '</strong><p>' + escapeHtml(item.description || "") + '</p>' +
          (item.project_url ? '<a href="' + escapeHtml(item.project_url) + '" target="_blank" rel="noopener noreferrer">Open project ↗</a>' : '') +
          '</div><button type="button" class="portfolio-delete" data-item-id="' + item.id + '">Remove</button></article>').join("")
        : '<p class="muted-status">Add projects or case studies to build your portfolio.</p>';
      list.querySelectorAll(".portfolio-delete").forEach(function (button) {
        button.addEventListener("click", async function () {
          try {
            await api("/api/portfolio", { method: "DELETE", body: JSON.stringify({ id: Number(button.dataset.itemId) }) });
            await loadPortfolio();
          } catch (error) {
            list.insertAdjacentHTML("afterbegin", '<p class="status-error">' + escapeHtml(error.message) + '</p>');
          }
        });
      });
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  function escapeHtml(value) {
    const element = document.createElement("div");
    element.textContent = String(value);
    return element.innerHTML;
  }

  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      const user = await api("/api/login", { method: "POST", body: JSON.stringify({ email: loginForm.elements.email.value, password: loginForm.elements.password.value }) });
      showDashboard(user);
    } catch (error) { setStatus(loginForm, error.message, false); }
  });

  registerForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      await api("/api/register", { method: "POST", body: JSON.stringify({ name: registerForm.elements.name.value, email: registerForm.elements.email.value, password: registerForm.elements.password.value, accountType: registerForm.elements.accountType.value }) });
      setStatus(registerForm, "Account created. Sign in to continue.", true);
      document.querySelector('[data-tab="login"]').click();
      loginForm.elements.email.value = registerForm.elements.email.value;
    } catch (error) { setStatus(registerForm, error.message, false); }
  });

  logout.addEventListener("click", async function () {
    await api("/api/logout", { method: "POST", body: "{}" });
    window.location.reload();
  });

  document.querySelector("#order-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await api("/api/orders", { method: "POST", body: JSON.stringify({ details: form.details.value }) });
      setStatus(form, "Service request submitted.", true);
      form.reset();
      loadOrders();
    } catch (error) { setStatus(form, error.message, false); }
  });

  document.querySelector("#blog-contribute-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api("/api/blog/contribute", {
        method: "POST",
        body: JSON.stringify({
          title: form.elements.title.value,
          category: form.elements.category.value,
          excerpt: form.elements.excerpt.value,
          body: form.elements.body.value
        })
      });
      setStatus(form, "Story submitted for review.", true);
      form.reset();
      form.elements.category.value = "Community";
      await loadMyBlogPosts();
    } catch (error) {
      setStatus(form, error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#profile-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      const updated = await api("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          name: form.elements.name.value,
          headline: form.elements.headline.value,
          bio: form.elements.bio.value,
          location: form.elements.location.value,
          skills: form.elements.skills.value
        })
      });
      document.querySelector("#portal-name").textContent = "Welcome, " + updated.name;
      setStatus(form, "Profile saved and visible in the marketplace.", true);
    } catch (error) {
      setStatus(form, error.message, false);
    }
  });

  document.querySelector("#portfolio-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api("/api/portfolio", {
        method: "POST",
        body: JSON.stringify({
          title: form.elements.title.value,
          description: form.elements.description.value,
          projectUrl: form.elements.projectUrl.value
        })
      });
      setStatus(form, "Portfolio item added.", true);
      form.reset();
      await loadPortfolio();
    } catch (error) {
      setStatus(form, error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#mark-notifications-read").addEventListener("click", async function () {
    try {
      await api("/api/notifications/read", { method: "POST", body: "{}" });
      await loadNotifications();
    } catch (error) {
      const list = document.querySelector("#notification-list");
      list.insertAdjacentHTML("afterbegin", '<p class="status-error">' + escapeHtml(error.message) + '</p>');
    }
  });

  loadSession();
});
