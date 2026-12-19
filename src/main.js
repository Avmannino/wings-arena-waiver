import { SAVE_URL } from "./config.js";
import { initWixAutoHeight } from "./wixAutoHeight.js";

const $ = (id) => document.getElementById(id);

const form = $("waiver-form");
const fields = $("form-fields");
const submitButton = $("submit-button");

const canvas = $("signature-pad");
const ctx = canvas.getContext("2d");

let config = null;
let drawing = false;
let hasSignature = false;
let lastPoint = null;
let submitting = false;
let pendingSubmission = null;


// ==================================================
// LOAD WAIVER FROM GOOGLE APPS SCRIPT
// ==================================================

async function initialize() {
  try {
    if (
      !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/
        .test(SAVE_URL)
    ) {
      throw new Error(
        "The Google Apps Script URL has not been configured."
      );
    }

    const response = await fetch(SAVE_URL, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(
        "Unable to connect to the waiver service."
      );
    }

    config = await response.json();

    if (!config.ok || !config.waiver) {
      throw new Error(
        "The waiver service is unavailable."
      );
    }

    renderWaiver();
    updateSignatureMethod();

    $("loading").hidden = true;
    $("waiver-section").hidden = false;
    form.hidden = false;

    submitButton.disabled = false;

  } catch (error) {
    $("loading").hidden = false;
    $("loading").className = "notice error";

    $("loading").textContent =
      "Unable to load waiver: " + error.message;

    submitButton.disabled = true;
  }
}


// ==================================================
// RENDER WAIVER LANGUAGE
// ==================================================

function renderWaiver() {
  $("event-title").textContent =
    config.eventName;

  $("waiver-title").textContent =
    config.waiver.title;

  $("waiver-version").textContent =
    "Waiver Version " + config.version;

  $("waiver-warning").textContent =
    config.waiver.warning;

  $("agreement-text").textContent =
    config.agreement;

  $("consent-text").textContent =
    config.electronicConsent;

  const container = $("waiver-text");

  container.replaceChildren();

  const intro = document.createElement("p");

  intro.textContent =
    config.waiver.introduction;

  container.appendChild(intro);

  const list = document.createElement("ol");

  config.waiver.provisions.forEach(
    (provision) => {
      const li = document.createElement("li");

      li.textContent = provision;

      list.appendChild(li);
    }
  );

  container.appendChild(list);

  config.waiver.closing.forEach(
    (paragraph, index) => {
      const p = document.createElement("p");

      p.textContent = paragraph;

      if (
        index ===
        config.waiver.closing.length - 1
      ) {
        p.className =
          "final-acknowledgment";
      }

      container.appendChild(p);
    }
  );
}


// ==================================================
// SIGNATURE METHOD
// ==================================================

function getSignatureMethod() {
  return document.querySelector(
    'input[name="signature-method"]:checked'
  ).value;
}


function updateSignatureMethod() {
  const typed =
    getSignatureMethod() === "typed";

  $("drawn-signature").hidden = typed;

  $("typed-signature").hidden = !typed;

  $("typed-name").disabled = !typed;

  $("typed-name").required = typed;
}


document
  .querySelectorAll(
    'input[name="signature-method"]'
  )
  .forEach((radio) => {
    radio.addEventListener(
      "change",
      updateSignatureMethod
    );
  });


// ==================================================
// DRAWN SIGNATURE
// ==================================================

ctx.lineWidth = 3.5;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.strokeStyle = "#14243c";


function getPoint(event) {
  const rect =
    canvas.getBoundingClientRect();

  return {
    x:
      (event.clientX - rect.left) *
      (canvas.width / rect.width),

    y:
      (event.clientY - rect.top) *
      (canvas.height / rect.height),
  };
}


canvas.addEventListener(
  "pointerdown",
  (event) => {
    if (
      submitting ||
      pendingSubmission ||
      event.button !== 0 ||
      !event.isPrimary
    ) {
      return;
    }

    event.preventDefault();

    canvas.setPointerCapture(
      event.pointerId
    );

    drawing = true;

    lastPoint = getPoint(event);
  }
);


canvas.addEventListener(
  "pointermove",
  (event) => {
    if (
      !drawing ||
      !lastPoint ||
      !event.isPrimary
    ) {
      return;
    }

    const point = getPoint(event);

    if (
      Math.abs(point.x - lastPoint.x) +
      Math.abs(point.y - lastPoint.y) <
      0.5
    ) {
      return;
    }

    ctx.beginPath();

    ctx.moveTo(
      lastPoint.x,
      lastPoint.y
    );

    ctx.lineTo(
      point.x,
      point.y
    );

    ctx.stroke();

    lastPoint = point;

    hasSignature = true;

    $("signature-placeholder").hidden =
      true;
  }
);


function stopDrawing() {
  drawing = false;

  lastPoint = null;
}


canvas.addEventListener(
  "pointerup",
  stopDrawing
);

canvas.addEventListener(
  "pointercancel",
  stopDrawing
);

canvas.addEventListener(
  "lostpointercapture",
  stopDrawing
);


$("clear-signature").addEventListener(
  "click",
  () => {
    if (
      submitting ||
      pendingSubmission
    ) {
      return;
    }

    ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    hasSignature = false;

    $("signature-placeholder").hidden =
      false;
  }
);


// ==================================================
// EMERGENCY CONTACT
// ==================================================

// Mirrors the Apps Script check: blank is fine, but a
// partial entry needs both a name and a full phone number.
$("emergency-contact").addEventListener(
  "input",
  (event) => {
    const value = event.target.value.trim();

    const digits =
      value.replace(/\D/g, "").length;

    const complete =
      /\p{L}/u.test(value) &&
      digits >= 10 &&
      digits <= 20;

    event.target.setCustomValidity(
      !value || complete
        ? ""
        : "Enter both a name and a phone number with area code, or leave this blank."
    );
  }
);


// ==================================================
// COLLECT FORM DATA
// ==================================================

function normalize(value) {
  return value
    .trim()
    .replace(/\s+/g, " ");
}


function collectSubmission() {
  const signatureMethod =
    getSignatureMethod();

  const signerName = normalize(
    $("signer-name").value
  );

  let signature;

  if (signatureMethod === "typed") {
    signature = normalize(
      $("typed-name").value
    );

    if (
      signature.toLowerCase() !==
      signerName.toLowerCase()
    ) {
      throw new Error(
        "Your typed signature must match your full name."
      );
    }

  } else {
    if (!hasSignature) {
      throw new Error(
        "Please draw your signature before submitting."
      );
    }

    signature =
      canvas.toDataURL("image/png");
  }

  return {
    reference:
      "w-" +
      crypto.randomUUID().replace(/-/g, ""),

    waiverVersion:
      config.version,

    waiverDigest:
      config.digest,

    signerName,

    signingAs:
      "adult",

    email:
      normalize($("email").value),

    phone:
      normalize($("phone").value),

    address:
      normalize($("address").value),

    minors: [],

    emergencyContact:
      normalize(
        $("emergency-contact").value
      ),

    authorizedPickup:
      "",

    signatureMethod,

    signature,

    agreed:
      $("agreed").checked,

    electronicConsent:
      $("electronic-consent").checked,
  };
}


// ==================================================
// STATUS MESSAGES
// ==================================================

function showStatus(
  message,
  type = "info"
) {
  const status = $("form-status");

  status.textContent = message;

  status.className =
    message ? type : "";
}


function setSubmitting(value) {
  submitting = value;

  submitButton.disabled = value;

  submitButton.textContent = value
    ? "Submitting Waiver..."
    : pendingSubmission
      ? "Retry Submission"
      : "Submit Signed Waiver";

  fields.disabled =
    value || pendingSubmission !== null;
}


// ==================================================
// SUCCESS SCREEN
// ==================================================

function showEmailStatus(emailed, email) {
  const status = $("email-status");

  // Stays hidden unless the server reports on the email.
  status.hidden =
    typeof emailed !== "boolean";

  status.textContent = emailed
    ? "A copy of your signed waiver has been emailed to " +
      email +
      "."
    : "We could not email your copy. Please contact Greenwich Skating Club with your reference number to request one.";
}


function showSuccess(reference, emailed) {
  $("reference-number").textContent =
    reference;

  showEmailStatus(
    emailed,
    pendingSubmission.email
  );

  pendingSubmission = null;

  form.reset();

  ctx.clearRect(
    0,
    0,
    canvas.width,
    canvas.height
  );

  hasSignature = false;

  form.hidden = true;

  $("waiver-section").hidden = true;

  $("success-section").hidden = false;

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}


// ==================================================
// SUBMIT WAIVER
// ==================================================

form.addEventListener(
  "submit",
  async (event) => {
    event.preventDefault();

    if (submitting) {
      return;
    }

    showStatus("");

    try {
      if (!pendingSubmission) {
        if (!form.reportValidity()) {
          return;
        }

        pendingSubmission =
          collectSubmission();
      }

    } catch (error) {
      showStatus(
        error.message,
        "error"
      );

      return;
    }

    setSubmitting(true);

    showStatus(
      "Saving your signed waiver. Please do not close this page."
    );

    try {
      const response = await fetch(
        SAVE_URL,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "text/plain;charset=UTF-8",
          },

          body:
            JSON.stringify(
              pendingSubmission
            ),

          credentials: "omit",

          redirect: "follow",
        }
      );

      if (!response.ok) {
        throw new Error(
          "Server response unavailable."
        );
      }

      const result =
        await response.json();

      if (result.ok) {
        showSuccess(
          result.reference ||
          pendingSubmission.reference,
          result.emailed
        );

        return;
      }

      if (result.code === "outdated") {
        showStatus(
          "The waiver wording has been updated. Reload the page and review the new waiver before signing.",
          "error"
        );

        submitButton.disabled = true;

        submitButton.textContent =
          "Reload Required";

        return;
      }

      if (result.code === "invalid") {
        pendingSubmission = null;

        showStatus(
          result.message ||
          "Please review the submitted information.",
          "error"
        );

        setSubmitting(false);

        return;
      }

      if (result.code === "conflict") {
        showStatus(
          "This submission could not be safely retried. Please contact Greenwich Skating Club with your reference: " +
          pendingSubmission.reference,
          "error"
        );

        submitButton.disabled = true;

        submitButton.textContent =
          "Contact Greenwich Skating Club";

        return;
      }

      showStatus(
        result.message ||
        "Your submission could not be confirmed. Please retry.",
        "error"
      );

      setSubmitting(false);

    } catch {
      showStatus(
        "We could not confirm whether your waiver was saved. " +
        "Please use Retry Submission without refreshing the page. " +
        "Your reference is " +
        pendingSubmission.reference +
        ".",
        "error"
      );

      setSubmitting(false);
    }
  }
);


// ==================================================
// INITIALIZE WIX AUTO-HEIGHT
// ==================================================

initWixAutoHeight();


// ==================================================
// INITIALIZE WAIVER
// ==================================================

initialize();