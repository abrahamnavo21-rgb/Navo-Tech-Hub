/* ==================================================================
   General website behaviour: menu, contact details, contact form.
   You normally don't need to edit this file.
   ================================================================== */
(function () {
  "use strict";
  var config = window.SITE_CONFIG || {};

  // ---- 1. Fill in business details from config.js ----
  document.querySelectorAll("[data-config]").forEach(function (el) {
    var key = el.getAttribute("data-config");
    var value = config[key];
    if (!value) return;
    el.textContent = value;
    if (key === "email") el.href = "mailto:" + value;
    if (key === "phone") el.href = "tel:" + value.replace(/[^\d+]/g, "");
  });

  // ---- 2. Current year in the footer ----
  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  // ---- 3. Mobile menu (the ☰ button on small screens) ----
  var toggle = document.querySelector(".nav-toggle");
  var menu = document.getElementById("nav-menu");
  if (toggle && menu) {
    toggle.addEventListener("click", function () {
      var isOpen = menu.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });
    // Close the menu after tapping a link
    menu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        menu.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open menu");
      });
    });
  }

  // ---- 4. Contact form ----
  var form = document.getElementById("contact-form");
  if (!form) return;
  var status = form.querySelector(".form-status");

  function setStatus(text, type) {
    status.textContent = text;
    status.className = "form-status " + (type || "");
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();

    var name = form.name.value.trim();
    var email = form.email.value.trim();
    var service = form.service.value;
    var message = form.message.value.trim();

    // Highlight empty or wrong fields
    var problems = [];
    [["name", !name], ["email", !isValidEmail(email)], ["message", !message]].forEach(function (pair) {
      form[pair[0]].classList.toggle("invalid", pair[1]);
      if (pair[1]) problems.push(pair[0]);
    });
    if (problems.length) {
      setStatus("Please fill in your name, a valid email and a message.", "error");
      form[problems[0]].focus();
      return;
    }

    // Option A: send to Formspree (or similar) if configured
    if (config.formEndpoint) {
      setStatus("Sending…");
      fetch(config.formEndpoint, {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, email: email, service: service, message: message })
      })
        .then(function (res) {
          if (!res.ok) throw new Error("Request failed");
          form.reset();
          setStatus("Thank you! Your message has been sent. We'll be in touch soon.", "ok");
        })
        .catch(function () {
          setStatus("Sorry, something went wrong. Please email us directly at " + (config.email || "our email address") + ".", "error");
        });
      return;
    }

    // Option B: open the visitor's email app with the message filled in
    var subject = "Website enquiry: " + service;
    var body = "Name: " + name + "\nEmail: " + email + "\nService: " + service + "\n\n" + message;
    window.location.href = "mailto:" + (config.email || "") +
      "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    setStatus("Opening your email app… If nothing happens, email us at " + (config.email || "our email address") + ".", "ok");
  });
})();
