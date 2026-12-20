"use strict";

document.addEventListener("DOMContentLoaded", function () {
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
    const status = document.querySelector(".portal-status") || document.querySelector("#admin-login-status");
    if (status) {
      status.textContent = messages[googleError] || "Google sign-in failed.";
      status.className = "portal-status status-error";
    }
  }
  const savedTheme = localStorage.getItem("brightpath-theme");
  const preferredTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = savedTheme || preferredTheme;

  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".nav-links");

  if (toggle && nav) {
    const headerNav = document.querySelector(".nav");
    if (!nav.querySelector('a[href="portal.html"]')) {
      const portalLink = document.createElement("a");
      portalLink.href = "portal.html";
      portalLink.textContent = "Client portal";
      nav.insertBefore(portalLink, nav.querySelector(".nav-button"));
    }
    if (!nav.querySelector('a[href="auth.html"]')) {
      const authLink = document.createElement("a");
      authLink.href = "auth.html";
      authLink.textContent = "Sign in";
      nav.insertBefore(authLink, nav.querySelector(".nav-button"));
    }
    if (!nav.querySelector('a[href="blog.html"]')) {
      const blogLink = document.createElement("a");
      blogLink.href = "blog.html";
      blogLink.textContent = "Blog";
      nav.insertBefore(blogLink, nav.querySelector(".nav-button"));
    }
    if (!nav.querySelector('a[href="marketplace.html"]')) {
      const marketplaceLink = document.createElement("a");
      marketplaceLink.href = "marketplace.html";
      marketplaceLink.textContent = "Marketplace";
      nav.insertBefore(marketplaceLink, nav.querySelector(".nav-button"));
    }
    const actions = document.createElement("div");
    actions.className = "nav-actions";

    const searchButton = document.createElement("button");
    searchButton.type = "button";
    searchButton.className = "icon-button search-button";
    searchButton.setAttribute("aria-label", "Search website");
    searchButton.textContent = "⌕";
    actions.appendChild(searchButton);

    const themeButton = document.createElement("button");
    themeButton.type = "button";
    themeButton.className = "icon-button theme-button";
    themeButton.setAttribute("aria-label", "Switch colour mode");
    themeButton.innerHTML = document.documentElement.dataset.theme === "dark" ? "☀" : "◐";
    actions.appendChild(themeButton);

    if (headerNav) headerNav.insertBefore(actions, toggle);

    themeButton.addEventListener("click", function () {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("brightpath-theme", next);
      themeButton.innerHTML = next === "dark" ? "☀" : "◐";
    });

    function closeMenu() {
      nav.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open navigation menu");
    }

    toggle.addEventListener("click", function () {
      const isOpen = toggle.getAttribute("aria-expanded") !== "true";
      nav.classList.toggle("open", isOpen);
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
    });

    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (toggle.getAttribute("aria-expanded") === "true") {
          closeMenu();
          toggle.focus();
        }
        document.querySelector(".search-overlay")?.remove();
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 850) closeMenu();
    });

    searchButton.addEventListener("click", openSearch);
  }

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  const message = document.getElementById("message");
  const messageCount = document.getElementById("message-count");
  if (message && messageCount) {
    const updateCount = function () {
      messageCount.textContent = message.value.length + " / 4000 characters";
    };
    message.addEventListener("input", updateCount);
    updateCount();
  }

  document.querySelectorAll(".copy-value").forEach(function (button) {
    button.addEventListener("click", async function () {
      const source = document.getElementById(button.dataset.copy);
      if (!source) return;
      try {
        await navigator.clipboard.writeText(source.textContent.trim());
        const original = button.textContent;
        button.textContent = "Copied";
        button.setAttribute("aria-live", "polite");
        setTimeout(function () { button.textContent = original; }, 1600);
      } catch {
        button.textContent = "Copy unavailable";
      }
    });
  });

  const enquiryForm = document.querySelector('form[name="brightpath-enquiry"]');
  if (enquiryForm) {
    enquiryForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = enquiryForm.querySelector('button[type="submit"]');
      if (button) {
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.textContent = "Sending enquiry...";
      }
      try {
        const response = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: enquiryForm.elements.name.value,
            email: enquiryForm.elements.email.value,
            service: enquiryForm.elements.service.value,
            message: enquiryForm.elements.message.value
          })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "The enquiry could not be submitted");
        window.location.assign("/thank-you.html");
      } catch (error) {
        let status = enquiryForm.querySelector(".contact-submit-status");
        if (!status) {
          status = document.createElement("p");
          status.className = "contact-submit-status status-error";
          status.setAttribute("role", "status");
          enquiryForm.appendChild(status);
        }
        status.textContent = error.message;
        if (button) {
          button.disabled = false;
          button.removeAttribute("aria-busy");
          button.innerHTML = 'Send enquiry <span aria-hidden="true">→</span>';
        }
      }
    });
  }

  document.querySelectorAll("[data-google-signin]").forEach(function (button) {
    button.addEventListener("click", function () {
      button.disabled = true;
      const next = window.location.pathname.includes("admin.html") ? "/admin.html" : "/portal.html";
      const returnTo = window.location.pathname.includes("admin.html")
        ? "/admin.html"
        : window.location.pathname.includes("auth.html") ? "/auth.html" : "/portal.html";
      const params = new URLSearchParams({ next: next, return_to: returnTo });
      const signupTab = document.querySelector('[data-auth-tab="signup"][aria-selected="true"]');
      const accountType = document.getElementById("signup-account-type");
      if (signupTab && accountType) params.set("account_type", accountType.value);
      window.location.assign("/api/auth/google/start?" + params.toString());
    });
  });

  const searchItems = [
    { title: "BrightPath blog", type: "Journal", url: "blog.html" },
    { title: "Website development", type: "Service", url: "services.html#websites" },
    { title: "Brand identity & graphic design", type: "Service", url: "services.html#branding" },
    { title: "Digital marketing & content", type: "Service", url: "services.html#marketing" },
    { title: "Digital consultation", type: "Service", url: "services.html#consultation" },
    { title: "About BrightPath", type: "Page", url: "about.html" },
    { title: "View capabilities", type: "Page", url: "portfolio.html" },
    { title: "Request a quotation", type: "Contact", url: "contact.html" },
    { title: "Bank payment details", type: "Payment", url: "payment.html" },
    { title: "Customer support", type: "Support", url: "support.html" },
    { title: "Privacy policy", type: "Policy", url: "privacy.html" },
    { title: "Terms & conditions", type: "Policy", url: "terms.html" }
  ];

  function openSearch() {
    if (document.querySelector(".search-overlay")) return;
    const overlay = document.createElement("div");
    overlay.className = "search-overlay";
    overlay.innerHTML =
      '<div class="search-dialog" role="dialog" aria-modal="true" aria-label="Search BrightPath">' +
      '<div class="search-top"><label for="site-search">Search BrightPath</label><button type="button" class="search-close" aria-label="Close search">×</button></div>' +
      '<input id="site-search" class="site-search" type="search" autocomplete="off" placeholder="Search services, pages and policies">' +
      '<div class="search-results" aria-live="polite"></div></div>';
    document.body.appendChild(overlay);

    const input = overlay.querySelector("#site-search");
    const results = overlay.querySelector(".search-results");
    const close = function () { overlay.remove(); };
    overlay.querySelector(".search-close").addEventListener("click", close);
    overlay.addEventListener("click", function (event) { if (event.target === overlay) close(); });
    input.addEventListener("input", function () {
      const query = input.value.trim().toLowerCase();
      const matches = query
        ? searchItems.filter(item => (item.title + " " + item.type).toLowerCase().includes(query)).slice(0, 8)
        : searchItems.slice(0, 5);
      results.innerHTML = matches.length
        ? matches.map(item => '<a href="' + item.url + '"><span>' + item.type + '</span><strong>' + item.title + '</strong><b aria-hidden="true">→</b></a>').join("")
        : '<p class="search-empty">No results found. Try “website”, “branding” or “contact”.</p>';
    });
    input.dispatchEvent(new Event("input"));
    input.focus();
  }

  const assistant = document.createElement("aside");
  assistant.className = "assistant";
  assistant.innerHTML =
    '<button class="assistant-toggle" type="button" aria-expanded="false" aria-controls="assistant-panel"><span aria-hidden="true">✦</span><b>Ask BrightPath</b></button>' +
    '<div class="assistant-panel" id="assistant-panel" hidden>' +
    '<div class="assistant-header"><div><span class="assistant-status"></span><strong>BrightPath Assistant</strong></div><button type="button" class="assistant-close" aria-label="Close assistant">×</button></div>' +
    '<div class="assistant-messages" aria-live="polite"><div class="assistant-message assistant-ai"><span>Assistant</span><p>Hello. I can explain our services, help you prepare a quotation request or direct you to human support.</p><div class="assistant-prompts"><button type="button" data-assistant-prompt="What services do you offer?">Services</button><button type="button" data-assistant-prompt="How do I request a quotation?">Quotation</button><button type="button" data-assistant-prompt="How do I contact a human?">Human help</button></div></div></div>' +
    '<form class="assistant-form"><label class="sr-only" for="assistant-input">Ask a question</label><input id="assistant-input" autocomplete="off" maxlength="500" placeholder="Ask about our services"><button type="submit" aria-label="Send message">→</button></form>' +
    '<p class="assistant-disclaimer">AI-generated guidance. It may not provide prices or verified account information.</p></div>';
  document.body.appendChild(assistant);

  const assistantToggle = assistant.querySelector(".assistant-toggle");
  const assistantPanel = assistant.querySelector(".assistant-panel");
  assistantToggle.addEventListener("click", function () {
    const open = assistantPanel.hidden;
    assistantPanel.hidden = !open;
    assistantToggle.setAttribute("aria-expanded", String(open));
    if (open) assistant.querySelector("#assistant-input").focus();
  });
  assistant.querySelector(".assistant-close").addEventListener("click", function () {
    assistantPanel.hidden = true;
    assistantToggle.setAttribute("aria-expanded", "false");
  });

  assistant.querySelectorAll("[data-assistant-prompt]").forEach(function (prompt) {
    prompt.addEventListener("click", function () {
      const input = assistant.querySelector("#assistant-input");
      input.value = prompt.dataset.assistantPrompt;
      assistant.querySelector(".assistant-form").requestSubmit();
    });
  });

  assistant.querySelector(".assistant-form").addEventListener("submit", function (event) {
    event.preventDefault();
    const input = assistant.querySelector("#assistant-input");
    const question = input.value.trim();
    if (!question) return;
    const messages = assistant.querySelector(".assistant-messages");
    messages.insertAdjacentHTML("beforeend", '<div class="assistant-message assistant-user"><span>You</span><p></p></div>');
    messages.lastElementChild.querySelector("p").textContent = question;

    const answer = getAssistantAnswer(question);
    setTimeout(function () {
      const message = document.createElement("div");
      message.className = "assistant-message assistant-ai";
      message.innerHTML = "<span>Assistant</span>";
      const paragraph = document.createElement("p");
      paragraph.textContent = answer;
      message.appendChild(paragraph);
      messages.appendChild(message);
      messages.scrollTop = messages.scrollHeight;
    }, 350);
    input.value = "";
  });

  function getAssistantAnswer(question) {
    const text = question.toLowerCase();
    if (text.includes("whatsapp") || text.includes("human") || text.includes("live")) {
      return "For direct human help, WhatsApp 08069999389 or email georgefrankincense55@gmail.com. A WhatsApp chat link is also available on the contact page.";
    }
    if (text.includes("quotation") || text.includes("estimate") || text.includes("quote")) {
      return "Use the enquiry form and include your goals, preferred service, timeline and any examples. The BrightPath team will review the details and respond by email.";
    }
    if (text.includes("price") || text.includes("cost") || text.includes("how much")) {
      return "We do not publish fixed prices in this assistant. The right approach depends on your scope. Use the quotation form to describe your needs for a reviewed estimate.";
    }
    if (text.includes("website") || text.includes("landing") || text.includes("web")) {
      return "BrightPath can discuss responsive business websites and landing pages. View the Website development section or send a project brief through the contact form.";
    }
    if (text.includes("brand") || text.includes("logo") || text.includes("design") || text.includes("graphic")) {
      return "Brand support includes identity concepts, colours, typography and promotional or social-media graphics. Use the services page to describe what you need.";
    }
    if (text.includes("marketing") || text.includes("social") || text.includes("content")) {
      return "We can discuss social content, promotional campaigns and clear business communication. A suitable plan depends on your audience and goals.";
    }
    if (text.includes("payment") || text.includes("pay")) {
      return "Payment arrangements must be confirmed before work begins. No payment status is verified by this assistant.";
    }
    if (text.includes("project") || text.includes("track") || text.includes("status")) {
      return "You can start by submitting a project enquiry. A verified project-tracking account will be available when the customer portal backend is connected.";
    }
    if (text.includes("human") || text.includes("support") || text.includes("contact")) {
      return "For human support, use the contact page or email georgefrankincense55@gmail.com or geoverse1678@gmail.com.";
    }
    return "I can help with website development, brand and graphic design, digital marketing, content, consultation and project enquiries. For a specific request, please use the contact form.";
  }
});
