(function () {
  "use strict";

  var form = document.getElementById("loginForm");
  var loginMode = document.getElementById("loginMode");
  var signupMode = document.getElementById("signupMode");
  var nameField = document.getElementById("nameField");
  var phoneField = document.getElementById("phoneField");
  var fullName = document.getElementById("fullName");
  var phone = document.getElementById("phone");
  var email = document.getElementById("email");
  var password = document.getElementById("password");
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
    if (normalized.indexOf("user already registered") !== -1) {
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
    fullName.required = signup;
    phone.required = signup;
    password.autocomplete = signup ? "new-password" : "current-password";
    submitButton.textContent = signup ? "Daftar pelanggan" : "Masuk";
    loginMode.setAttribute("aria-pressed", String(!signup));
    signupMode.setAttribute("aria-pressed", String(signup));
    showMessage("");
  }

  loginMode.addEventListener("click", function () { setMode(false); });
  signupMode.addEventListener("click", function () { setMode(true); });

  var params = new URLSearchParams(window.location.search);
  if (params.get("pesan")) showMessage(params.get("pesan"));

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    showMessage("");
    submitButton.disabled = true;

    try {
      var authResult;
      if (isSignup) {
        if (!fullName.value.trim()) {
          showMessage("Nama lengkap wajib diisi.");
          return;
        }
        var digits = phone.value.replace(/\D/g, "");
        if (digits.length < 8) {
          showMessage("Nomor handphone harus berisi minimal 8 digit.");
          return;
        }

        authResult = await window.db.auth.signUp({
          email: email.value.trim(),
          password: password.value,
          options: {
            data: {
              nama_lengkap: fullName.value.trim(),
              nomor_handphone: phone.value.trim()
            }
          }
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
          showMessage("Pendaftaran berhasil. Periksa email Anda untuk mengonfirmasi akun.");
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

      await window.AjaCleanAuth.redirectForUser(authResult.data.user.id);
    } catch (error) {
      showMessage(readableError(error));
    } finally {
      submitButton.disabled = false;
    }
  });
})();
