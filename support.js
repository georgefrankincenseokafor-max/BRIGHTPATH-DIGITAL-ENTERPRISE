"use strict";

document.addEventListener("DOMContentLoaded", function () {
  const form = document.querySelector("#support-form");
  const status = document.querySelector("#support-status");

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = "Submitting...";
    status.className = "portal-status";
    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.elements.name.value,
          email: form.elements.email.value,
          subject: form.elements.subject.value,
          message: form.elements.message.value
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The ticket could not be submitted");
      status.textContent = "Ticket #" + data.id + " created. The BrightPath team can review it.";
      status.className = "portal-status status-success";
      form.reset();
    } catch (error) {
      status.textContent = error.message;
      status.className = "portal-status status-error";
    } finally {
      button.disabled = false;
    }
  });
});
