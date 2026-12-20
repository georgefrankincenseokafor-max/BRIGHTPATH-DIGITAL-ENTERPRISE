"use strict";

document.addEventListener("DOMContentLoaded", function () {
  const tabs = document.querySelectorAll(".auth-tab");
  const signin = document.querySelector("#email-signin");
  const signup = document.querySelector("#email-signup");

  function selectTab(tab, focus) {
    tabs.forEach(function (item) {
      item.classList.remove("active");
      item.setAttribute("aria-selected", "false");
      item.setAttribute("tabindex", "-1");
    });
    tab.classList.add("active");
    tab.setAttribute("aria-selected", "true");
    tab.setAttribute("tabindex", "0");
    signin.hidden = tab.dataset.authTab !== "signin";
    signup.hidden = tab.dataset.authTab !== "signup";
    if (focus) tab.focus();
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      selectTab(tab, false);
    });
    tab.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = tab.dataset.authTab === "signin" ? tabs[1] : tabs[0];
      selectTab(next, true);
    });
  });

  document.querySelectorAll("[data-password-toggle]").forEach(function (button) {
    button.addEventListener("click", function () {
      const input = document.getElementById(button.dataset.passwordToggle);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.textContent = show ? "Hide" : "Show";
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      button.setAttribute("aria-pressed", String(show));
      input.focus();
    });
  });

  const signupPassword = document.querySelector("#signup-password");
  const strengthBar = document.querySelector(".password-strength");
  signupPassword.addEventListener("input", function () {
    const value = signupPassword.value;
    let score = 0;
    if (value.length >= 10) score++;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[^A-Za-z0-9]/.test(value)) score++;
    strengthBar.dataset.strength = score ? String(score) : "";
  });

  async function api(path, options) {
    const response = await fetch(path, Object.assign({ headers: { "Content-Type": "application/json" } }, options));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The request could not be completed");
    return data;
  }

  function setStatus(form, message, success) {
    const status = form.querySelector(".auth-status");
    status.textContent = message;
    status.className = "auth-status " + (success ? "status-success" : "status-error");
  }

  const googleError = new URLSearchParams(window.location.search).get("google_error");
  if (googleError) {
    const messages = {
      not_configured: "Google sign-in is not configured on this server.",
      invalid_state: "Google sign-in could not be verified. Please try again.",
      missing_code: "Google did not return an authorization code.",
      token_exchange_failed: "Google sign-in could not be completed.",
      email_not_verified: "Only accounts with a verified Google email may sign in.",
      access_denied: "Google sign-in was cancelled."
    };
    setStatus(signin, messages[googleError] || "Google sign-in failed.", false);
  }

  signin.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = signin.querySelector('button[type="submit"]');
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Signing in...";
    setStatus(signin, "Signing in...", false);
    try {
      await api("/api/login", {
        method: "POST",
        body: JSON.stringify({ email: signin.elements.email.value, password: signin.elements.password.value })
      });
      window.location.assign("/portal.html");
    } catch (error) {
      setStatus(signin, error.message, false);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
    }
  });

  signup.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = signup.querySelector('button[type="submit"]');
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Creating account...";
    setStatus(signup, "Creating account...", false);
    try {
      await api("/api/register", {
        method: "POST",
        body: JSON.stringify({ name: signup.elements.name.value, email: signup.elements.email.value, password: signup.elements.password.value, accountType: signup.elements.accountType.value })
      });
      document.querySelector('[data-auth-tab="signin"]').click();
      signin.elements.email.value = signup.elements.email.value;
      setStatus(signin, "Account created. You can now sign in.", true);
      signin.elements.password.focus();
    } catch (error) {
      setStatus(signup, error.message, false);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = 'Create account <span aria-hidden="true">→</span>';
    }
  });

  document.querySelector("#forgot-password").addEventListener("click", async function () {
    const email = signin.elements.email.value.trim();
    if (!email) {
      setStatus(signin, "Enter your email address first.", false);
      signin.elements.email.focus();
      return;
    }
    try {
      await api("/api/password/reset/request", { method: "POST", body: JSON.stringify({ email }) });
      setStatus(signin, "If configured, password-reset instructions will be sent.", true);
    } catch (error) {
      setStatus(signin, error.message, false);
    }
  });

  api("/api/me").then(function () {
    window.location.assign("/portal.html");
  }).catch(function () {});
});
