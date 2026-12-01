(function () {
  "use strict";

  var form = document.getElementById("loginForm");
  var loginMode = document.getElementById("loginMode");
  var signupMode = document.getElementById("signupMode");
  var nameField = document.getElementById("nameField");
  var phoneField = document.getElementById("phoneField");
  var emailField = document.getElementById("emailField");
  var fullName = document.getElementById("fullName");
  var phone = document.getElementById("phone");
  var email = document.getElementById("email");
  var password = document.getElementById("password");
  var togglePassword = document.getElementById("togglePassword");
  var submitButton = document.getElementById("submitButton");
  var message = document.getElementById("authMessage");
  var isSignup = false;

  function showMessage(text) {
    message.textContent = text;
  }

  function readableError(error) {
    var detail = error && error.message ? error.message : "";
    var normalized = detail.toLowerCase();
    if (normalized.indexOf("invalid login credentials") !== -1) {
      return "Email atau password salah.";
    }
    if (normalized.indexOf("email not confirmed") !== -1) {
      return "Email belum dikonfirmasi. Periksa kotak masuk email Anda.";
    }
    if (normalized.indexOf("email address") !== -1 && normalized.indexOf("invalid") !== -1) {
      return "Format email belum valid.";
    }
    if (normalized.indexOf("already registered") !== -1 || normalized.indexOf("already been registered") !== -1) {
      return "Email ini sudah terdaftar. Silakan masuk.";
    }
    if (normalized.indexOf("password") !== -1 && normalized.indexOf("weak") !== -1) {
      return "Password terlalu mudah ditebak. Gunakan password yang lebih kuat.";
    }
    return "Permintaan gagal. " + (detail || "Silakan coba lagi.");
  }

  function setMode(signup) {
    isSignup = signup;
    nameField.hidden = !signup;
    phoneField.hidden = !signup;
    emailField.hidden = false;
    fullName.required = signup;
    phone.required = signup;
    email.required = true;
    password.autocomplete = signup ? "new-password" : "current-password";
    submitButton.textContent = signup ? "Daftar pelanggan" : "Masuk";
    loginMode.setAttribute("aria-pressed", String(!signup));
    signupMode.setAttribute("aria-pressed", String(signup));
    showMessage("");
  }

  loginMode.addEventListener("click", function () { setMode(false); });
  signupMode.addEventListener("click", function () { setMode(true); });
  togglePassword.addEventListener("click", function () {
    var showPassword = password.type === "password";
    password.type = showPassword ? "text" : "password";
    togglePassword.textContent = showPassword ? "Sembunyikan" : "Tampilkan";
    togglePassword.setAttribute("aria-pressed", String(showPassword));
  });

  setMode(false);
  var params = new URLSearchParams(window.location.search);
  if (params.get("pesan")) showMessage(params.get("pesan"));

  function normalizePhone(value) {
    var trimmed = value.trim();
    var digits = trimmed.replace(/\D/g, "");
    var normalized;

    if (trimmed.charAt(0) === "+") {
      normalized = "+" + digits;
    } else if (digits.indexOf("0") === 0) {
      normalized = "+62" + digits.slice(1);
    } else if (digits.indexOf("62") === 0) {
      normalized = "+" + digits;
    } else if (digits.indexOf("8") === 0) {
      normalized = "+62" + digits;
    } else {
      return "";
    }

    return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : "";
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    showMessage("");
    submitButton.disabled = true;

    try {
      var authResult;

      if (isSignup) {
        if (!fullName.value.trim()) {
          showMessage("Nama wajib diisi.");
          return;
        }
        if (!email.value.trim() || email.validity.typeMismatch) {
          showMessage("Format email belum valid.");
          return;
        }
        var normalizedPhone = normalizePhone(phone.value);
        if (!normalizedPhone) {
          showMessage("Format nomor telepon belum valid. Gunakan 08xxxxxxxxxx atau +628xxxxxxxxxx.");
          return;
        }

        var metadata = {
          nama_lengkap: fullName.value.trim(),
          nomor_handphone: normalizedPhone
        };

        authResult = await window.db.auth.signUp({
          email: email.value.trim(),
          password: password.value,
          options: { data: metadata }
        });
        if (authResult.error) {
          showMessage(readableError(authResult.error));
          return;
        }
        if (!authResult.data.user) {
          showMessage("Pendaftaran tidak menghasilkan akun. Silakan coba lagi.");
          return;
        }
        if (!authResult.data.session) {
          showMessage("Pendaftaran berhasil. Periksa email untuk mengonfirmasi akun.");
          return;
        }
      } else {
        authResult = await window.db.auth.signInWithPassword({
          email: email.value.trim(),
          password: password.value
        });
        if (authResult.error) {
          showMessage(readableError(authResult.error));
          return;
        }
      }

      await window.AjaCleanAuth.redirectForUser(authResult.data.user.id, params.get("next"));
    } catch (error) {
      showMessage(readableError(error));
    } finally {
      submitButton.disabled = false;
    }
  });
})();
