"use strict";

document.addEventListener("DOMContentLoaded", function () {
  const jobsList = document.querySelector("#job-list");
  const profilesList = document.querySelector("#profile-list");
  const status = document.querySelector("#marketplace-status");
  let user = null;
  let jobsTimer = null;
  let profilesTimer = null;

  function escapeHtml(value) {
    const element = document.createElement("div");
    element.textContent = String(value == null ? "" : value);
    return element.innerHTML;
  }

  async function api(path, options) {
    const response = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, options));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request could not be completed");
    return data;
  }

  function setStatus(element, message, success) {
    element.textContent = message;
    element.className = "portal-status " + (success ? "status-success" : "status-error");
  }

  function formatMoney(minor) {
    if (!Number.isFinite(Number(minor))) return "Budget not specified";
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(minor) / 100);
  }

  async function loadJobs() {
    const params = new URLSearchParams();
    const query = document.querySelector("#job-search").value.trim();
    const category = document.querySelector("#job-category").value;
    if (query) params.set("q", query);
    if (category !== "All") params.set("category", category);
    try {
      const jobs = await api("/api/jobs?" + params.toString());
      jobsList.innerHTML = jobs.length ? jobs.map(function (job) {
        let action = '<p class="muted-status">Sign in as a freelancer to send a proposal.</p>';
        if (user && user.account_type === "freelancer") {
          action = job.my_application_status
            ? '<p class="job-applied-status">Your proposal: ' + escapeHtml(job.my_application_status) + '</p>'
            : '<details class="job-apply"><summary>Send a proposal <span aria-hidden="true">+</span></summary><form class="job-application-form" data-job-id="' + job.id + '">' +
              '<label>How will you deliver this project?<textarea name="proposal" rows="4" minlength="20" maxlength="4000" required></textarea></label>' +
              '<div class="application-inputs"><label>Proposed budget (NGN)<input name="budget" type="number" min="1" step="1" required></label><label>Delivery days<input name="deliveryDays" type="number" min="1" max="3650" required></label></div>' +
              '<button class="btn primary" type="submit">Submit proposal <span aria-hidden="true">→</span></button><p class="portal-status" role="status"></p></form></details>';
        } else if (user && user.account_type === "client") {
          action = '<p class="muted-status">Client account — freelancer proposals are not available to this account.</p>';
        }
        return '<article class="marketplace-job"><div class="job-card-top"><span class="job-category">' + escapeHtml(job.category) + '</span><time>' + escapeHtml(job.created_at) + '</time></div>' +
          '<h3>' + escapeHtml(job.title) + '</h3><p class="job-description">' + escapeHtml(job.description) + '</p>' +
          (job.skills ? '<p class="job-skills"><strong>Skills:</strong> ' + escapeHtml(job.skills) + '</p>' : '') +
          '<div class="job-card-meta"><span>' + formatMoney(job.budget_minor) + '</span><span>' + (job.deadline ? 'Due ' + escapeHtml(job.deadline) : 'Flexible deadline') + '</span><span>' + Number(job.application_count) + ' proposals</span></div>' +
          '<p class="job-client">Posted by ' + escapeHtml(job.client_name) + '</p>' + action + '</article>';
      }).join("") : '<p class="muted-status">No open projects match your search yet.</p>';
      jobsList.querySelectorAll(".job-application-form").forEach(function (form) {
        form.addEventListener("submit", async function (event) {
          event.preventDefault();
          const button = form.querySelector('button[type="submit"]');
          button.disabled = true;
          try {
            await api("/api/jobs/" + form.dataset.jobId + "/applications", {
              method: "POST",
              body: JSON.stringify({
                proposal: form.elements.proposal.value,
                budget: form.elements.budget.value,
                deliveryDays: form.elements.deliveryDays.value
              })
            });
            setStatus(form.querySelector(".portal-status"), "Proposal submitted.", true);
            await Promise.all([loadJobs(), loadMyApplications()]);
          } catch (error) {
            setStatus(form.querySelector(".portal-status"), error.message, false);
          } finally {
            button.disabled = false;
          }
        });
      });
    } catch (error) {
      jobsList.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadProfiles() {
    const params = new URLSearchParams();
    const query = document.querySelector("#profile-search").value.trim();
    const type = document.querySelector("#profile-type").value;
    if (query) params.set("q", query);
    if (type) params.set("type", type);
    try {
      const profiles = await api("/api/marketplace/profiles?" + params.toString());
      profilesList.innerHTML = profiles.length ? profiles.map(function (profile) {
        return '<article class="profile-card" data-profile-id="' + profile.id + '"><span class="profile-type">' + escapeHtml(profile.account_type === "freelancer" ? "Freelancer" : "Client / job poster") + '</span>' +
          '<h3>' + escapeHtml(profile.name) + '</h3><p class="profile-headline">' + escapeHtml(profile.headline || "BrightPath community member") + '</p>' +
          (profile.location ? '<p class="profile-location">' + escapeHtml(profile.location) + '</p>' : '') +
          (profile.skills ? '<p class="profile-skills">' + escapeHtml(profile.skills) + '</p>' : '') +
          '<details class="profile-details"><summary>About and portfolio (' + Number(profile.portfolio_count) + ')</summary><div class="public-profile-content"><p>Loading profile...</p></div></details></article>';
      }).join("") : '<p class="muted-status">No community profiles match yet.</p>';
      profilesList.querySelectorAll(".profile-details").forEach(function (details) {
        details.addEventListener("toggle", async function () {
          if (!details.open || details.dataset.loaded) return;
          details.dataset.loaded = "true";
          const card = details.closest("[data-profile-id]");
          const content = details.querySelector(".public-profile-content");
          try {
            const profile = await api("/api/marketplace/profiles/" + card.dataset.profileId);
            content.innerHTML = '<p>' + escapeHtml(profile.bio || "This member has not added a bio yet.") + '</p>' +
              (profile.portfolio.length ? profile.portfolio.map(function (item) {
                return '<article class="public-portfolio-item"><strong>' + escapeHtml(item.title) + '</strong><p>' + escapeHtml(item.description) + '</p>' +
                  (item.project_url ? '<a href="' + escapeHtml(item.project_url) + '" target="_blank" rel="noopener noreferrer">View project ↗</a>' : '') + '</article>';
              }).join("") : '<p class="muted-status">No portfolio items yet.</p>');
          } catch (error) {
            content.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
            delete details.dataset.loaded;
          }
        });
      });
    } catch (error) {
      profilesList.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadMyJobs() {
    const list = document.querySelector("#my-jobs-list");
    const applicationsPanel = document.querySelector("#applications-panel");
    try {
      const jobs = await api("/api/jobs/mine");
      list.innerHTML = jobs.length ? jobs.map(function (job) {
        return '<article class="my-job-row"><div><strong>' + escapeHtml(job.title) + '</strong><span>' + escapeHtml(job.category) + ' · ' + escapeHtml(job.status) + ' · ' + Number(job.application_count) + ' proposals</span></div>' +
          (job.status === "Open" ? '<button type="button" class="view-applications" data-job-id="' + job.id + '" data-job-title="' + escapeHtml(job.title) + '">Review proposals</button>' : '') + '</article>';
      }).join("") : '<p class="muted-status">You have not posted a job yet.</p>';
      list.querySelectorAll(".view-applications").forEach(function (button) {
        button.addEventListener("click", async function () {
          applicationsPanel.hidden = false;
          applicationsPanel.innerHTML = '<h3>Proposals for ' + escapeHtml(button.dataset.jobTitle) + '</h3><p class="muted-status">Loading proposals...</p>';
          try {
            const applications = await api("/api/jobs/" + button.dataset.jobId + "/applications");
            applicationsPanel.innerHTML = '<h3>Proposals for ' + escapeHtml(button.dataset.jobTitle) + '</h3>' +
              (applications.length ? applications.map(function (application) {
                return '<article class="proposal-card"><strong>' + escapeHtml(application.freelancer_name) + '</strong>' +
                  (application.headline ? '<p>' + escapeHtml(application.headline) + '</p>' : '') +
                  '<p>' + escapeHtml(application.proposal) + '</p><div class="job-card-meta"><span>' + formatMoney(application.proposed_budget_minor) + '</span><span>' + Number(application.delivery_days) + ' days</span></div>' +
                  '<button type="button" class="award-proposal" data-job-id="' + button.dataset.jobId + '" data-application-id="' + application.id + '">Award project</button></article>';
              }).join("") : '<p class="muted-status">No proposals have arrived yet.</p>');
            applicationsPanel.querySelectorAll(".award-proposal").forEach(function (award) {
              award.addEventListener("click", async function () {
                if (!window.confirm("Award this job to the selected freelancer? Other pending proposals will be declined. This does not process a payment.")) return;
                award.disabled = true;
                try {
                  await api("/api/jobs/" + award.dataset.jobId + "/award", {
                    method: "POST",
                    body: JSON.stringify({ applicationId: Number(award.dataset.applicationId) })
                  });
                  await Promise.all([loadMyJobs(), loadJobs()]);
                  applicationsPanel.innerHTML = '<p class="status-success">Project awarded. No payment or escrow has been processed.</p>';
                } catch (error) {
                  award.disabled = false;
                  applicationsPanel.insertAdjacentHTML("afterbegin", '<p class="status-error">' + escapeHtml(error.message) + '</p>');
                }
              });
            });
          } catch (error) {
            applicationsPanel.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
          }
        });
      });
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  async function loadMyApplications() {
    const list = document.querySelector("#my-applications-list");
    if (!list) return;
    try {
      const applications = await api("/api/jobs/mine");
      list.innerHTML = applications.length ? applications.map(function (application) {
        return '<article class="my-job-row"><div><strong>' + escapeHtml(application.title) + '</strong><span>' + escapeHtml(application.category) + ' · Proposal ' + escapeHtml(application.application_status) + ' · Job ' + escapeHtml(application.job_status) + '</span></div>' +
          '<p>' + formatMoney(application.proposed_budget_minor) + ' · ' + Number(application.delivery_days) + ' days</p></article>';
      }).join("") : '<p class="muted-status">You have not submitted any proposals yet.</p>';
    } catch (error) {
      list.innerHTML = '<p class="status-error">' + escapeHtml(error.message) + '</p>';
    }
  }

  document.querySelector("#job-search").addEventListener("input", function () {
    window.clearTimeout(jobsTimer);
    jobsTimer = window.setTimeout(loadJobs, 180);
  });
  document.querySelector("#job-category").addEventListener("change", loadJobs);
  document.querySelector("#profile-search").addEventListener("input", function () {
    window.clearTimeout(profilesTimer);
    profilesTimer = window.setTimeout(loadProfiles, 180);
  });
  document.querySelector("#profile-type").addEventListener("change", loadProfiles);

  document.querySelector("#job-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api("/api/jobs", {
        method: "POST",
        body: JSON.stringify({
          title: form.elements.title.value,
          category: form.elements.category.value,
          budget: form.elements.budget.value,
          deadline: form.elements.deadline.value,
          skills: form.elements.skills.value,
          description: form.elements.description.value
        })
      });
      setStatus(form.querySelector(".portal-status"), "Job posted to the live marketplace.", true);
      form.reset();
      await Promise.all([loadJobs(), loadMyJobs()]);
    } catch (error) {
      setStatus(form.querySelector(".portal-status"), error.message, false);
    } finally {
      button.disabled = false;
    }
  });

  api("/api/me").then(function (profile) {
    user = profile;
    document.querySelector("#marketplace-tools").hidden = false;
    if (user.account_type === "client") {
      document.querySelector("#client-tools").hidden = false;
      loadMyJobs();
    } else {
      document.querySelector("#freelancer-tools").hidden = false;
      loadMyApplications();
    }
    loadJobs();
  }).catch(function () {
    status.innerHTML = 'To post projects or send proposals, <a href="portal.html">sign in or create a marketplace account</a>.';
  });

  if ("EventSource" in window) {
    const events = new EventSource("/api/events");
    events.addEventListener("open", function () {
      document.querySelector("#market-live-label").textContent = "Live updates connected";
    });
    events.addEventListener("error", function () {
      document.querySelector("#market-live-label").textContent = "Reconnecting to live updates";
    });
    events.addEventListener("job", function () {
      loadJobs();
      if (user && user.account_type === "client") loadMyJobs();
      if (user && user.account_type === "freelancer") loadMyApplications();
    });
    events.addEventListener("profile", loadProfiles);
  } else {
    document.querySelector("#market-live-label").textContent = "Refresh for updates";
  }

  loadJobs();
  loadProfiles();
});
