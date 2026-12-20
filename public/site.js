const formMessage = (form, message, isError = false) => {
  const status = form.querySelector(".form-status");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", isError);
};

document.querySelectorAll("[data-record-form]").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    formMessage(form, "Sending…");
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your request could not be sent.");
      form.reset();
      formMessage(form, result.message || "Thank you. Your request has been received.");
    } catch (error) {
      formMessage(form, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
});

const availabilityButton = document.querySelector("#check-room-availability");
if (availabilityButton) {
  const form = availabilityButton.closest("form");
  const status = document.querySelector("#room-availability-status");
  const submit = form.querySelector('button[type="submit"]');
  availabilityButton.addEventListener("click", async () => {
    const data = Object.fromEntries(new FormData(form).entries());
    status.textContent = "Checking dates…";
    submit.disabled = true;
    try {
      const response = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not check availability.");
      status.textContent = result.message;
      submit.disabled = !result.available;
    } catch (error) {
      status.textContent = error.message;
      submit.disabled = true;
    }
  });
}

document.querySelectorAll("[data-room-details]").forEach((button) => {
  button.addEventListener("click", () => {
    const details = button.closest(".room-details");
    const panel = details.querySelector(".room-full-details");
    const open = panel.hidden;
    panel.hidden = !open;
    button.textContent = open ? "Hide room details" : "View room details";
  });
});

document.querySelectorAll("[data-date-min='today']").forEach((input) => {
  input.min = new Date().toISOString().slice(0, 10);
});
