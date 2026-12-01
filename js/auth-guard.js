(function () {
  "use strict";

  var roleHomes = {
    pelanggan: "cust.html",
    pekerja: "kar.html",
    pemilik: "ow.html"
  };
  var pageRoles = {
    "cust.html": "pelanggan",
    "lacak.html": "pelanggan",
    "riwayat.html": "pelanggan",
    "profil.html": "pelanggan",
    "promo.html": "pelanggan",
    "kar.html": "pekerja",
    "ow.html": "pemilik",
    "ad.html": "pemilik"
  };

  function showNotice(message) {
    var notice = document.getElementById("authGuardNotice");
    if (!notice) {
      notice = document.createElement("p");
      notice.id = "authGuardNotice";
      notice.setAttribute("role", "alert");
      notice.style.cssText = "margin:16px;padding:12px;color:#8a1f11;background:#fff0ed;border-radius:8px";
      document.body.insertBefore(notice, document.body.firstChild);
    }
    notice.textContent = message;
  }

  function loginUrl(message, next) {
    var url = new URL("login.html", window.location.href);
    if (message) url.searchParams.set("pesan", message);
    var destination = orderDestination(next);
    if (destination) url.searchParams.set("next", destination);
    return url.toString();
  }

  function orderDestination(next) {
    if (next === "cust.html#booking" || next === "cust.html#form-order") return next;
    if (next === "booking.html") return "cust.html#booking";

    var legacyService = typeof next === "string" &&
      /^booking\.html\?layanan=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:#form-order)?$/i.exec(next);
    if (legacyService) {
      return "cust.html?layanan=" + legacyService[1] + "#form-order";
    }

    return typeof next === "string" &&
      /^cust\.html\?layanan=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}#form-order$/i.test(next)
      ? next
      : "";
  }

  async function signOutAndRedirect(message) {
    var result = await window.db.auth.signOut();
    if (result.error) {
      message += " Sesi belum berhasil ditutup: " + result.error.message;
    }
    window.location.replace(loginUrl(message));
  }

  async function getProfile(userId) {
    var result = await window.db
      .from("profiles")
      .select("nama_lengkap, nomor_handphone, alamat, peran, aktif")
      .eq("id", userId)
      .maybeSingle();

    if (result.error) {
      return { message: "Profil tidak dapat dibaca: " + result.error.message, logout: false };
    }
    if (!result.data) {
      return { message: "Profil akun tidak ditemukan. Silakan masuk kembali.", logout: true };
    }
    if (result.data.aktif !== true) {
      return { message: "Akun ini sedang dinonaktifkan. Silakan hubungi pemilik AjaClean.", logout: true };
    }
    if (!roleHomes[result.data.peran]) {
      return { message: "Peran akun tidak dikenali. Silakan hubungi pemilik AjaClean.", logout: true };
    }

    return { profile: result.data, home: roleHomes[result.data.peran] };
  }

  function applyProfile(profile, email) {
    var name = typeof profile.nama_lengkap === "string" ? profile.nama_lengkap.trim() : "";
    var displayName = name || "Nama belum tersedia";
    var initial = name ? name.charAt(0).toLocaleUpperCase("id-ID") : "?";
    var phone = typeof profile.nomor_handphone === "string" ? profile.nomor_handphone.trim() : "";
    var address = typeof profile.alamat === "string" ? profile.alamat.trim() : "";

    document.querySelectorAll(".account-name, [data-profile-name]").forEach(function (element) {
      element.textContent = displayName;
    });
    document.querySelectorAll(".avatar, [data-profile-initial]").forEach(function (element) {
      element.textContent = initial;
    });

    var emailElement = document.querySelector("[data-profile-email]");
    if (emailElement) emailElement.textContent = email || "Belum diisi";

    var phoneElement = document.querySelector("[data-profile-phone]");
    if (phoneElement) phoneElement.textContent = phone || "Belum diisi";

    var addressElement = document.querySelector("[data-profile-address]");
    if (addressElement) addressElement.textContent = address || "Belum diisi";

    var greeting = document.querySelector("[data-profile-greeting]");
    if (greeting) {
      greeting.textContent = "Selamat datang, " + displayName + ". Berikut ringkasan pekerjaan operasional AjaClean.";
    }
  }

  async function redirectForUser(userId, next) {
    var result = await getProfile(userId);
    if (!result.home) {
      if (result.logout) {
        var signOutResult = await window.db.auth.signOut();
        if (signOutResult.error) {
          result.message += " Sesi belum berhasil ditutup: " + signOutResult.error.message;
        }
      }
      showNotice(result.message);
      return;
    }
    var orderPage = orderDestination(next);
    var destination = orderPage && result.profile.peran === "pelanggan"
      ? orderPage
      : result.home;
    window.location.replace(destination);
  }

  async function requireRole(requiredRole) {
    var result = await window.db.auth.getSession();
    if (result.error) {
      window.location.replace(loginUrl("Sesi tidak dapat diperiksa: " + result.error.message));
      return;
    }
    if (!result.data.session) {
      var next = "";
      if (window.location.pathname.split("/").pop() === "cust.html" &&
          (window.location.hash === "#booking" || window.location.hash === "#form-order")) {
        var serviceId = new URLSearchParams(window.location.search).get("layanan");
        next = window.location.hash === "#booking"
          ? "cust.html#booking"
          : serviceId
            ? "cust.html?layanan=" + serviceId + "#form-order"
            : "cust.html#form-order";
      }
      window.location.replace(loginUrl("", next));
      return;
    }

    var profile = await getProfile(result.data.session.user.id);
    if (!profile.home) {
      if (profile.logout) {
        await signOutAndRedirect(profile.message);
      } else {
        window.location.replace(loginUrl(profile.message));
      }
      return;
    }
    if (profile.profile.peran !== requiredRole) {
      window.location.replace(profile.home);
      return;
    }
    applyProfile(profile.profile, result.data.session.user.email);
    document.body.hidden = false;
  }

  async function signOut() {
    var result = await window.db.auth.signOut();
    if (result.error) {
      showNotice("Tidak dapat keluar: " + result.error.message);
      return;
    }
    window.location.replace("login.html");
  }

  document.querySelectorAll("[data-logout]").forEach(function (button) {
    button.addEventListener("click", signOut);
  });

  var filename = window.location.pathname.split("/").pop();
  var requiredRole = document.body.getAttribute("data-auth-role") || pageRoles[filename];
  if (requiredRole) requireRole(requiredRole);

  window.AjaCleanAuth = {
    redirectForUser: redirectForUser,
    requireRole: requireRole,
    signOut: signOut
  };
})();
